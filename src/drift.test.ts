// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH
//
// Synthetic fixtures only — no Anthropic bytes.

import { describe, expect, it } from "vitest";

import { checkDrift } from "./drift";
import { sha256 } from "./hash";
import type { PatchManifest } from "./manifest";

const fakeBytes = Buffer.from("pretend binary contents", "latin1");
const fakeHash = sha256(fakeBytes);

const manifest: PatchManifest = {
  schemaVersion: 1,
  entries: {
    "9.9.9": {
      claudeCodeVersion: "9.9.9",
      anchors: [{ algorithm: "sha256", hash: fakeHash }],
      edits: [{ description: "noop", find: "x", replace: "y", expectedMatchCount: 1 }],
    },
  },
};

describe("checkDrift", () => {
  it("refuses an unknown version", () => {
    const r = checkDrift("1.2.3", fakeBytes, manifest);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/no manifest entry/);
  });

  it("refuses a hash mismatch", () => {
    const r = checkDrift("9.9.9", Buffer.from("different", "latin1"), manifest);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/does not match/);
  });

  it("accepts a matching version + hash", () => {
    const r = checkDrift("9.9.9", fakeBytes, manifest);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.entry.claudeCodeVersion).toBe("9.9.9");
  });

  it("refuses an empty recorded anchor hash (placeholder)", () => {
    const placeholder: PatchManifest = {
      schemaVersion: 1,
      entries: {
        "0.0.0": { claudeCodeVersion: "0.0.0", anchors: [{ algorithm: "sha256", hash: "" }], edits: [] },
      },
    };
    expect(checkDrift("0.0.0", fakeBytes, placeholder).ok).toBe(false);
  });

  it("refuses against the built-in placeholder manifest (default) for any real version", () => {
    // No real version matches the placeholder key, so the default lookup fails closed.
    expect(checkDrift("2.1.207", fakeBytes).ok).toBe(false);
  });
});
