#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

/**
 * `ccctl-patch` — the applier CLI.
 *
 * Pipeline: locate-binary -> detect-version -> drift-check (fail-closed) ->
 * backup -> apply-manifest (length-exact) -> re-sign -> verify -> report. It
 * reads the transformation from a manifest — the built-in placeholder, or an
 * external one via `--manifest` — and applies it to the user's OWN installed
 * Claude Code binary. No Anthropic bytes ship with this tool: the original is
 * read from the user's disk, and the manifest describes structure-anchored
 * regexes, never verbatim binary windows.
 *
 * Fail-closed: if the located binary's version has no manifest entry, or its
 * hash does not match a recorded anchor, the applier REFUSES to run. The
 * built-in MANIFEST is an inert placeholder, so against a real binary the drift
 * check will (correctly) refuse until a populated manifest is supplied.
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { applyEdits, PatchError, verifyPatched, type AppliedEdit } from "./apply.js";
import {
  backupBinary,
  codesignAdhoc,
  detectVersion,
  locateBinary,
  readBinary,
  restoreBinary,
  writeBinary,
} from "./binary.js";
import { checkDrift } from "./drift.js";
import { sha256 } from "./hash.js";
import { MANIFEST, parseManifest, type PatchManifest } from "./manifest.js";
import { isSdkUrlHostAllowed, type PredicateConfig } from "./predicate.js";

/** Parsed CLI options. */
export interface CliOptions {
  /** Path to the Claude Code binary to patch (default: auto-detect). */
  readonly binaryPath?: string;
  /** Optional single tunnel host to additionally permit (self-check only). */
  readonly tunnelHost?: string;
  /** External patch manifest JSON path (default: built-in placeholder). */
  readonly manifestPath?: string;
  /** Restore the binary from its backup instead of patching. */
  readonly unpatch: boolean;
  /** Show what would change; write, back up, and re-sign nothing. */
  readonly dryRun: boolean;
  /** Print usage and exit. */
  readonly help: boolean;
}

const USAGE = `ccctl-patch — re-scope Claude Code's --sdk-url host allowlist (loopback/tunnel only)

Usage:
  ccctl-patch [--binary <path>] [--manifest <path>] [--tunnel-host <host>] [--dry-run]
  ccctl-patch --unpatch [--binary <path>]
  ccctl-patch --help

Options:
  -b, --binary <path>     Claude Code binary to patch (default: auto-detect on PATH)
  -m, --manifest <path>   external patch manifest JSON (default: built-in placeholder)
      --tunnel-host <h>   additionally permit this one host (beyond loopback)
      --dry-run           show what would change; do not write, back up, or re-sign
      --unpatch           restore the binary from its .ccctl-backup
  -h, --help              show this help

The built-in manifest is an inert placeholder: against a real binary the drift
check refuses until a populated manifest is supplied with --manifest.
`;

export function parseArgs(argv: readonly string[]): CliOptions {
  const opts: {
    binaryPath?: string;
    tunnelHost?: string;
    manifestPath?: string;
    unpatch: boolean;
    dryRun: boolean;
    help: boolean;
  } = { unpatch: false, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    if ((arg === "--binary" || arg === "-b") && value !== undefined) {
      opts.binaryPath = value;
      i += 1;
    } else if ((arg === "--manifest" || arg === "-m") && value !== undefined) {
      opts.manifestPath = value;
      i += 1;
    } else if (arg === "--tunnel-host" && value !== undefined) {
      opts.tunnelHost = value;
      i += 1;
    } else if (arg === "--unpatch") {
      opts.unpatch = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      opts.help = true;
    }
  }
  return opts;
}

function loadManifest(manifestPath: string | undefined): PatchManifest {
  if (manifestPath === undefined) return MANIFEST;
  let text: string;
  try {
    text = readFileSync(manifestPath, "utf8");
  } catch (cause) {
    throw new Error(`could not read manifest ${manifestPath}: ${(cause as Error).message}`);
  }
  return parseManifest(text);
}

/** Print the per-edit audit trail (structural descriptions + offsets only). */
function reportApplied(applied: readonly AppliedEdit[]): void {
  for (const edit of applied) {
    console.error(`  - ${edit.description}`);
    console.error(`      sites: ${edit.count}   offsets: ${edit.byteOffsets.join(", ")}`);
  }
}

/** Entry point. Wires the pipeline stages. */
export function main(argv: readonly string[]): void {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(USAGE);
    return;
  }

  const predicateConfig: PredicateConfig =
    options.tunnelHost !== undefined ? { tunnelHost: options.tunnelHost } : {};
  // Cheap self-check: the replacement logic must always permit loopback before
  // we would ever touch a binary (documents intent; catches a broken predicate).
  if (!isSdkUrlHostAllowed("http://127.0.0.1:4321/sdk", predicateConfig)) {
    throw new Error("ccctl-patch: internal error — loopback must always be permitted");
  }

  const binaryPath = locateBinary(options.binaryPath);

  if (options.unpatch) {
    // Restore the pristine backup verbatim — do NOT re-sign. The backup carries
    // the original valid signature; re-signing would change its bytes (and hash)
    // away from pristine, which also breaks a later re-patch's drift check.
    const backup = restoreBinary(binaryPath);
    console.error(`ccctl-patch: restored ${binaryPath}`);
    console.error(`  from backup : ${backup}`);
    console.error(`  now sha256  : ${sha256(readBinary(binaryPath))}`);
    return;
  }

  const manifest = loadManifest(options.manifestPath);
  const version = detectVersion(binaryPath);
  const bytes = readBinary(binaryPath);
  const pristineHash = sha256(bytes);

  const drift = checkDrift(version, bytes, manifest);
  if (!drift.ok) {
    console.error(`ccctl-patch: ${drift.reason}`);
    console.error(`  located     : ${binaryPath}`);
    console.error(`  version     : ${version}`);
    console.error(`  sha256      : ${pristineHash}`);
    process.exitCode = 1;
    return;
  }

  const { patched, applied } = applyEdits(bytes, drift.entry.edits);
  const stillPresent = verifyPatched(patched, drift.entry.edits);
  if (stillPresent.length > 0) {
    throw new PatchError(`verification failed — anchor(s) still present after patch: ${stillPresent.join("; ")}`);
  }
  const patchedHash = sha256(patched);

  if (options.dryRun) {
    console.error("ccctl-patch (dry-run — nothing written):");
    console.error(`  located     : ${binaryPath}`);
    console.error(`  version     : ${version}`);
    console.error(`  sha256 (in) : ${pristineHash}`);
    console.error(`  sha256 (out): ${patchedHash}  (pre-signature)`);
    console.error("  edits:");
    reportApplied(applied);
    return;
  }

  const backup = backupBinary(binaryPath);
  writeBinary(binaryPath, patched);
  const signed = codesignAdhoc(binaryPath);

  console.error("ccctl-patch: patched");
  console.error(`  located     : ${binaryPath}`);
  console.error(`  version     : ${version}`);
  console.error(`  backup      : ${backup}`);
  console.error(`  sha256 (in) : ${pristineHash}`);
  console.error(`  sha256 (out): ${patchedHash}  (pre-signature; re-sign alters the on-disk hash)`);
  console.error(`  re-sign     : ${signed.signed ? "ok" : signed.reason}`);
  console.error("  edits:");
  reportApplied(applied);
  console.error("");
  console.error("Re-run with --unpatch to restore the original from backup.");
}

// Auto-invoke only when run as the entry point — importing this module (e.g.
// from a test) must NOT execute the CLI.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
