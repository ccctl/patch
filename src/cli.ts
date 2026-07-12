#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

/**
 * `ccctl-patch` — the applier.
 *
 * Pipeline: locate-binary -> verify-anchor/drift-check -> apply-manifest ->
 * verify -> report. It reads the transformation from `manifest.ts` and applies
 * it to the user's OWN installed Claude Code binary. No Anthropic bytes ship
 * with this tool — the original is read from the user's disk.
 *
 * Fail-closed: if the located binary's version has no manifest entry, or its
 * recorded hash/anchor does not match, the applier REFUSES to run. It never
 * silently mis-patches.
 *
 * This is a skeleton framework: the version/anchor data is a placeholder (see
 * `manifest.ts`), so against a real binary the drift check will (correctly)
 * refuse until populated from the RE workspace.
 * // TODO: offsets/anchors sourced from hq/research/patch-derivation.md (RE workspace)
 */

import { createHash } from "node:crypto";
import { entryForVersion, type ManifestEntry } from "./manifest.js";
import { isSdkUrlHostAllowed, type PredicateConfig } from "./predicate.js";

/** Outcome of a drift check against a located binary. */
export type DriftResult =
  | { readonly ok: true; readonly entry: ManifestEntry }
  | { readonly ok: false; readonly reason: string };

/** Compute the sha256 hex digest of a buffer. */
export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Fail-closed drift check: the located binary must have a manifest entry for
 * its version AND match one of that entry's recorded anchors.
 *
 * @param version  version reported by the located Claude Code binary
 * @param bytes    the pristine binary contents
 */
export function checkDrift(version: string, bytes: Uint8Array): DriftResult {
  const entry = entryForVersion(version);
  if (entry === undefined) {
    return { ok: false, reason: `no manifest entry for Claude Code ${version} — refusing to patch` };
  }
  const digest = sha256(bytes);
  const matched = entry.anchors.some((anchor) => anchor.hash !== "" && anchor.hash === digest);
  if (!matched) {
    return {
      ok: false,
      reason: `binary hash ${digest} does not match any recorded anchor for ${version} — refusing to patch`,
    };
  }
  return { ok: true, entry };
}

/** Parsed CLI options. */
interface CliOptions {
  /** Path to the Claude Code binary to patch (locate step is stubbed). */
  readonly binaryPath?: string;
  /** Optional tunnel host to bake into the replacement predicate config. */
  readonly tunnelHost?: string;
}

function parseArgs(argv: readonly string[]): CliOptions {
  const options: { binaryPath?: string; tunnelHost?: string } = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    if ((arg === "--binary" || arg === "-b") && value !== undefined) {
      options.binaryPath = value;
      i += 1;
    } else if (arg === "--tunnel-host" && value !== undefined) {
      options.tunnelHost = value;
      i += 1;
    }
  }
  return options;
}

/**
 * Entry point. Wires the pipeline stages; the mutating stages are stubs pending
 * the RE-derived manifest data.
 */
export function main(argv: readonly string[]): void {
  const options = parseArgs(argv);
  const predicateConfig: PredicateConfig =
    options.tunnelHost !== undefined ? { tunnelHost: options.tunnelHost } : {};

  // Self-check the replacement logic is coherent with the requested config
  // before we would ever touch a binary (cheap, and documents intent).
  const loopbackWouldPass = isSdkUrlHostAllowed("http://127.0.0.1:4321/sdk", predicateConfig);
  if (!loopbackWouldPass) {
    throw new Error("ccctl-patch: internal error — loopback must always be permitted");
  }

  console.error("ccctl-patch (skeleton):");
  console.error("  1. locate-binary        : not implemented");
  console.error("     (would resolve the Claude Code install path; --binary overrides)");
  console.error(`     requested path        : ${options.binaryPath ?? "<auto-detect>"}`);
  console.error("  2. verify-anchor / drift : implemented, fail-closed (checkDrift)");
  console.error("  3. apply-manifest        : not implemented");
  console.error("  4. verify                : not implemented");
  console.error("  5. report                : not implemented");
  console.error("");
  console.error("Manifest data is a placeholder — the drift check will refuse a real binary");
  console.error("until offsets/anchors are sourced from the RE workspace.");
  process.exitCode = 1;
}

main(process.argv.slice(2));
