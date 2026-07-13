// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH
//
// Synthetic fixtures only — no Anthropic bytes. These exercise the generic
// length-exact splice engine against made-up "binaries".

import { describe, expect, it } from "vitest";

import { applyEdits, PatchError, renderReplacement, verifyPatched } from "./apply";
import type { PatchEdit } from "./manifest";

const bytes = (s: string): Uint8Array => Buffer.from(s, "latin1");
const text = (b: Uint8Array): string => Buffer.from(b).toString("latin1");

describe("renderReplacement", () => {
  it("substitutes numbered groups, $&, and $$", () => {
    const m = /a(bc)(d)/.exec("zabcdz") as RegExpMatchArray;
    expect(renderReplacement("[$1|$2|$&|$$]", m)).toBe("[bc|d|abcd|$]");
  });

  it("substitutes named groups", () => {
    const m = /(?<word>\w+)/.exec("hello") as RegExpMatchArray;
    expect(renderReplacement("<$<word>>", m)).toBe("<hello>");
  });
});

describe("applyEdits", () => {
  it("applies a length-exact literal edit and reports the offset", () => {
    const input = bytes("xx FLAG_ON xx");
    const edit: PatchEdit = { description: "flip flag", find: "FLAG_ON", replace: "FLAGOFF", expectedMatchCount: 1 };
    const { patched, applied } = applyEdits(input, [edit]);
    expect(text(patched)).toBe("xx FLAGOFF xx");
    expect(applied).toEqual([{ description: "flip flag", count: 1, byteOffsets: [3] }]);
    expect(patched.length).toBe(input.length);
  });

  it("preserves a captured symbol via a backreference (length-exact)", () => {
    // Mirrors the real shape: keep the matched name via $1, rewrite the body,
    // same total length. "orig" (4) -> literal "zzzz" (4); name unchanged.
    const input = bytes("function vXr(){return orig()}");
    const edit: PatchEdit = {
      description: "redirect getter",
      find: "function (\\w+)\\(\\)\\{return \\w+\\(\\)\\}",
      replace: "function $1(){return zzzz()}",
      expectedMatchCount: 1,
    };
    const { patched } = applyEdits(input, [edit]);
    expect(text(patched)).toBe("function vXr(){return zzzz()}");
    expect(patched.length).toBe(input.length);
  });

  it("refuses when the match count != expected (drift)", () => {
    const input = bytes("A A");
    const edit: PatchEdit = { description: "once only", find: "A", replace: "B", expectedMatchCount: 1 };
    expect(() => applyEdits(input, [edit])).toThrow(PatchError);
    expect(() => applyEdits(input, [edit])).toThrow(/expected 1 match.*found 2/);
  });

  it("refuses a non-length-exact replacement (would resize the binary)", () => {
    const input = bytes("keep AAAA keep");
    const edit: PatchEdit = { description: "grow", find: "AAAA", replace: "BBBBB", expectedMatchCount: 1 };
    expect(() => applyEdits(input, [edit])).toThrow(/not length-exact/);
  });

  it("refuses a zero-width anchor", () => {
    const edit: PatchEdit = { description: "zero-width", find: "(?=b)", replace: "", expectedMatchCount: 1 };
    expect(() => applyEdits(bytes("abc"), [edit])).toThrow(/empty string/);
  });

  it("applies multiple edits and leaves untouched bytes identical", () => {
    const input = bytes("PP one QQ two PP");
    const edits: PatchEdit[] = [
      { description: "e1", find: "one", replace: "ONE", expectedMatchCount: 1 },
      { description: "e2", find: "two", replace: "TWO", expectedMatchCount: 1 },
    ];
    const { patched } = applyEdits(input, edits);
    expect(text(patched)).toBe("PP ONE QQ TWO PP");
  });

  it("handles two sites for one edit (expectedMatchCount 2) with ascending offsets", () => {
    const input = bytes("GG .. GG");
    const edit: PatchEdit = { description: "both", find: "GG", replace: "HH", expectedMatchCount: 2 };
    const { patched, applied } = applyEdits(input, [edit]);
    expect(text(patched)).toBe("HH .. HH");
    expect(applied[0]?.byteOffsets).toEqual([0, 6]);
  });

  it("preserves high bytes (0x80..0xFF) around an edit", () => {
    const input = bytes("\x80\x81 FLAG_ON \xfe\xff");
    const edit: PatchEdit = { description: "flip", find: "FLAG_ON", replace: "FLAGOFF", expectedMatchCount: 1 };
    const { patched } = applyEdits(input, [edit]);
    expect(text(patched)).toBe("\x80\x81 FLAGOFF \xfe\xff");
    expect(patched.length).toBe(input.length);
  });
});

describe("verifyPatched", () => {
  it("returns empty when anchors are consumed", () => {
    const input = bytes("FLAG_ON");
    const edit: PatchEdit = { description: "flip", find: "FLAG_ON", replace: "FLAGOFF", expectedMatchCount: 1 };
    const { patched } = applyEdits(input, [edit]);
    expect(verifyPatched(patched, [edit])).toEqual([]);
  });

  it("flags an anchor that still matches", () => {
    const edit: PatchEdit = { description: "flip", find: "FLAG_ON", replace: "FLAGOFF", expectedMatchCount: 1 };
    expect(verifyPatched(bytes("FLAG_ON"), [edit])).toEqual(["flip"]);
  });
});
