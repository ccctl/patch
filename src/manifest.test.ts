// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

import { describe, expect, it } from "vitest";

import { entryForVersion, parseManifest } from "./manifest";

const good = JSON.stringify({
  schemaVersion: 1,
  entries: {
    "1.0.0": {
      claudeCodeVersion: "1.0.0",
      anchors: [{ algorithm: "sha256", hash: "abc" }],
      edits: [{ description: "d", find: "a", replace: "b", expectedMatchCount: 1 }],
    },
  },
});

describe("parseManifest", () => {
  it("parses a well-formed manifest", () => {
    const m = parseManifest(good);
    expect(entryForVersion("1.0.0", m)?.edits[0]?.find).toBe("a");
  });

  it("rejects invalid JSON", () => {
    expect(() => parseManifest("{not json")).toThrow(/not valid JSON/);
  });

  it("rejects an unsupported schemaVersion", () => {
    expect(() => parseManifest(JSON.stringify({ schemaVersion: 2, entries: {} }))).toThrow(/schemaVersion/);
  });

  it("rejects a non-string find", () => {
    const bad = JSON.stringify({
      schemaVersion: 1,
      entries: {
        "1.0.0": {
          claudeCodeVersion: "1.0.0",
          anchors: [],
          edits: [{ description: "d", find: 5, replace: "b", expectedMatchCount: 1 }],
        },
      },
    });
    expect(() => parseManifest(bad)).toThrow(/find must be a string/);
  });

  it("rejects a wrong anchor algorithm", () => {
    const bad = JSON.stringify({
      schemaVersion: 1,
      entries: {
        "1.0.0": { claudeCodeVersion: "1.0.0", anchors: [{ algorithm: "md5", hash: "x" }], edits: [] },
      },
    });
    expect(() => parseManifest(bad)).toThrow(/algorithm must be/);
  });

  it("preserves optional flags when present", () => {
    const withFlags = JSON.stringify({
      schemaVersion: 1,
      entries: {
        "1.0.0": {
          claudeCodeVersion: "1.0.0",
          anchors: [],
          edits: [{ description: "d", find: "a", replace: "b", expectedMatchCount: 1, flags: "m" }],
        },
      },
    });
    expect(parseManifest(withFlags).entries["1.0.0"]?.edits[0]?.flags).toBe("m");
  });
});
