// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH
//
// Round-trip contract for backup/restore. Uses tiny temp fixtures — no real
// binary, no Anthropic bytes. Guards the invariant that a restore reproduces the
// backed-up bytes verbatim (the unpatch path must not mutate/re-sign on restore).

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { BACKUP_SUFFIX, backupBinary, restoreBinary } from "./binary";

const dirs: string[] = [];
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "ccctl-patch-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("backupBinary / restoreBinary", () => {
  it("restores the pristine bytes verbatim after a modification", () => {
    const bin = join(scratch(), "fake-binary");
    writeFileSync(bin, "PRISTINE-CONTENT");
    expect(backupBinary(bin)).toBe(bin + BACKUP_SUFFIX);
    writeFileSync(bin, "PATCHED-XXXXXXXX"); // same length, different bytes
    restoreBinary(bin);
    expect(readFileSync(bin, "utf8")).toBe("PRISTINE-CONTENT");
  });

  it("does not overwrite an existing (pristine) backup on a second backup call", () => {
    const bin = join(scratch(), "fake-binary");
    writeFileSync(bin, "PRISTINE");
    backupBinary(bin);
    writeFileSync(bin, "PATCHEDX");
    backupBinary(bin); // must be a no-op — the first backup stays pristine
    restoreBinary(bin);
    expect(readFileSync(bin, "utf8")).toBe("PRISTINE");
  });

  it("throws when restoring without a backup", () => {
    const bin = join(scratch(), "no-backup");
    writeFileSync(bin, "x");
    expect(() => restoreBinary(bin)).toThrow(/no backup/);
  });
});
