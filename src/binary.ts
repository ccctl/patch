// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

/**
 * Binary IO for the applier: locate, version-detect, read/write, backup/restore,
 * and (macOS) ad-hoc re-sign. These are the effectful stages; the transformation
 * itself is pure (see `apply.ts`).
 */

import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join } from "node:path";

/** Suffix appended to a binary's path to hold its pristine backup. */
export const BACKUP_SUFFIX = ".ccctl-backup";

/** Well-known Claude Code install locations, tried in order when no --binary. */
function candidatePaths(): readonly string[] {
  const home = homedir();
  return [
    join(home, ".local", "bin", "claude"),
    "/usr/local/bin/claude",
    "/opt/homebrew/bin/claude",
    join(home, ".claude", "local", "claude"),
  ];
}

/**
 * Resolve the Claude Code binary to patch. `override` (from --binary) wins; else
 * try `which claude`, then the well-known locations. Throws if none exist.
 */
export function locateBinary(override?: string): string {
  if (override !== undefined) {
    if (!existsSync(override)) throw new Error(`--binary path does not exist: ${override}`);
    return override;
  }
  try {
    const which = execFileSync("which", ["claude"], { encoding: "utf8" }).trim();
    if (which !== "" && existsSync(which)) return which;
  } catch {
    // `which` found nothing — fall through to the well-known locations.
  }
  for (const candidate of candidatePaths()) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    "could not locate a Claude Code binary — pass --binary <path> (looked on PATH and in well-known locations)",
  );
}

/** Read a binary file into memory. */
export function readBinary(path: string): Uint8Array {
  return readFileSync(path);
}

/** Write patched bytes back, preserving the original's (executable) mode. */
export function writeBinary(path: string, bytes: Uint8Array): void {
  const { mode } = statSync(path);
  writeFileSync(path, bytes);
  chmodSync(path, mode);
}

/**
 * Detect the installed version by running `<binary> --version` and parsing the
 * first `x.y.z` it prints. Throws if the binary will not run or prints no version.
 */
export function detectVersion(path: string): string {
  let out: string;
  try {
    out = execFileSync(path, ["--version"], { encoding: "utf8", timeout: 30_000 });
  } catch (cause) {
    throw new Error(`could not run "${path} --version": ${(cause as Error).message}`);
  }
  const found = out.match(/\d+\.\d+\.\d+/)?.[0];
  if (found === undefined) throw new Error(`could not parse a version from: ${out.trim()}`);
  return found;
}

/**
 * Copy the binary to its pristine backup, once. If a backup already exists it is
 * NOT overwritten — the first backup is the pristine one; a second patch must
 * never clobber it with already-patched bytes. Returns the backup path.
 */
export function backupBinary(path: string): string {
  const backup = `${path}${BACKUP_SUFFIX}`;
  if (!existsSync(backup)) copyFileSync(path, backup);
  return backup;
}

/**
 * Restore the binary from its pristine backup. Throws if no backup exists.
 * Returns the backup path used.
 */
export function restoreBinary(path: string): string {
  const backup = `${path}${BACKUP_SUFFIX}`;
  if (!existsSync(backup)) throw new Error(`no backup to restore from: ${backup}`);
  const { mode } = statSync(path);
  copyFileSync(backup, path);
  chmodSync(path, mode);
  return backup;
}

/** Outcome of an ad-hoc re-sign attempt. */
export type CodesignResult =
  | { readonly signed: true }
  | { readonly signed: false; readonly reason: string };

/**
 * Ad-hoc re-sign the patched Mach-O so macOS will run it; reported no-op off
 * macOS. Length-exact edits keep every load command and segment offset valid, so
 * an ad-hoc signature is sufficient — no linker or segment fix-up is required.
 */
export function codesignAdhoc(path: string): CodesignResult {
  if (platform() !== "darwin") return { signed: false, reason: "not macOS — skipped" };
  try {
    execFileSync("codesign", ["--force", "--sign", "-", path], { stdio: "pipe" });
    return { signed: true };
  } catch (cause) {
    return { signed: false, reason: (cause as Error).message };
  }
}
