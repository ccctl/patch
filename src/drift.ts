// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

/**
 * The fail-closed drift gate. Before any bytes are touched, the located binary
 * must (a) have a manifest entry for its detected version and (b) hash-match one
 * of that entry's recorded anchors. Anything else = refuse, never mis-patch.
 */

import { sha256 } from "./hash.js";
import { entryForVersion, MANIFEST, type ManifestEntry, type PatchManifest } from "./manifest.js";

/** Outcome of a drift check against a located binary. */
export type DriftResult =
  | { readonly ok: true; readonly entry: ManifestEntry }
  | { readonly ok: false; readonly reason: string };

/**
 * Fail-closed drift check: the located binary must have a manifest entry for its
 * version AND match one of that entry's recorded (non-empty) anchors.
 *
 * @param version   version reported by the located Claude Code binary
 * @param bytes     the pristine binary contents
 * @param manifest  manifest to check against (defaults to the built-in placeholder)
 */
export function checkDrift(version: string, bytes: Uint8Array, manifest: PatchManifest = MANIFEST): DriftResult {
  const entry = entryForVersion(version, manifest);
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
