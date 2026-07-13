// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

/**
 * The patch engine: pure, length-exact, structure-anchored splicing.
 *
 * `applyEdits` operates on the binary as a latin1 string — a 1 char <-> 1 byte
 * bijection over 0x00..0xFF — so regex anchors and byte offsets line up exactly.
 * Every edit MUST be length-exact: the rendered replacement is asserted to be
 * the same byte length as the text it replaces, so offsets never shift and the
 * only post-processing a Mach-O needs is an ad-hoc re-sign (see `binary.ts`). A
 * non-length-exact edit is refused, never truncated or padded.
 *
 * This module ships NO Anthropic bytes: it is a generic find/replace engine. The
 * anchors and replacements are data (see `manifest.ts`), supplied at run time.
 */

import type { PatchEdit } from "./manifest.js";

/** Thrown when an edit cannot be applied safely (drift, non-exact length, ...). */
export class PatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PatchError";
  }
}

/** Record of one edit that was applied, for the audit report. */
export interface AppliedEdit {
  readonly description: string;
  /** How many sites were rewritten (equals the edit's expectedMatchCount). */
  readonly count: number;
  /** Byte offsets at which the replacement was spliced in (ascending). */
  readonly byteOffsets: readonly number[];
}

/** Result of {@link applyEdits}: the patched bytes plus a per-edit audit trail. */
export interface ApplyResult {
  readonly patched: Uint8Array;
  readonly applied: readonly AppliedEdit[];
}

/** Ensure a regex flag string contains "g" exactly once (needed for matchAll). */
function withGlobal(flags: string | undefined): string {
  const base = flags ?? "";
  return base.includes("g") ? base : `${base}g`;
}

function compile(edit: PatchEdit): RegExp {
  try {
    return new RegExp(edit.find, withGlobal(edit.flags));
  } catch (cause) {
    throw new PatchError(`edit "${edit.description}": invalid anchor regex — ${(cause as Error).message}`);
  }
}

/**
 * Render a replacement template against a concrete match, supporting the
 * standard `$1`..`$99`, `$&`, `$$`, and `$<name>` substitutions. Kept explicit
 * (rather than delegating to String.replace) so the rendered result can be
 * length-checked per match before anything is spliced.
 */
export function renderReplacement(template: string, match: RegExpMatchArray): string {
  return template.replace(/\$(\$|&|<[^>]+>|\d{1,2})/g, (_whole, token: string) => {
    if (token === "$") return "$";
    if (token === "&") return match[0];
    if (token.startsWith("<")) return match.groups?.[token.slice(1, -1)] ?? "";
    return match[Number(token)] ?? "";
  });
}

/**
 * Apply every edit to `bytes`, returning the patched bytes and an audit trail.
 * Fail-closed: a match-count mismatch, a zero-width anchor, or a non-length-exact
 * replacement throws {@link PatchError} and NO partial result is returned.
 */
export function applyEdits(bytes: Uint8Array, edits: readonly PatchEdit[]): ApplyResult {
  // latin1 gives a 1:1 char<->byte mapping, so match.index === byte offset and a
  // byte/ASCII replacement's .length === its byte length.
  let text = Buffer.from(bytes).toString("latin1");
  const applied: AppliedEdit[] = [];

  for (const edit of edits) {
    const re = compile(edit);
    const matches = [...text.matchAll(re)];
    if (matches.length !== edit.expectedMatchCount) {
      throw new PatchError(
        `edit "${edit.description}": expected ${edit.expectedMatchCount} match(es), found ${matches.length} — refusing (drift)`,
      );
    }
    const byteOffsets: number[] = [];
    // Right-to-left: robust even if an edit were not Δ=0 (it must be — asserted
    // below — but right-to-left keeps captured indices valid regardless).
    for (const m of [...matches].reverse()) {
      const original = m[0];
      const index = m.index ?? -1;
      if (index < 0) throw new PatchError(`edit "${edit.description}": match has no index`);
      if (original.length === 0) {
        throw new PatchError(`edit "${edit.description}": anchor matched an empty string — refusing`);
      }
      const rendered = renderReplacement(edit.replace, m);
      if (rendered.length !== original.length) {
        throw new PatchError(
          `edit "${edit.description}": replacement is not length-exact ` +
            `(anchor ${original.length}B, replacement ${rendered.length}B) — refusing (would resize the binary)`,
        );
      }
      text = text.slice(0, index) + rendered + text.slice(index + original.length);
      byteOffsets.push(index);
    }
    applied.push({ description: edit.description, count: matches.length, byteOffsets: byteOffsets.reverse() });
  }

  return { patched: Buffer.from(text, "latin1"), applied };
}

/**
 * Post-condition check: after {@link applyEdits}, none of the edits' anchors may
 * still match (each site was consumed by its replacement). Returns the
 * descriptions of any edits whose anchor unexpectedly still matches; an empty
 * array means the patch verified.
 */
export function verifyPatched(bytes: Uint8Array, edits: readonly PatchEdit[]): readonly string[] {
  const text = Buffer.from(bytes).toString("latin1");
  const stillPresent: string[] = [];
  for (const edit of edits) {
    if (compile(edit).test(text)) stillPresent.push(edit.description);
  }
  return stillPresent;
}
