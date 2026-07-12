// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

/**
 * Patch-manifest schema.
 *
 * A manifest describes a *transformation*, not a diff. It never embeds verbatim
 * windows of the Claude Code binary — only:
 *   - structure anchors (regexes) that locate the allowlist-check site, and
 *   - the replacement text to splice in at that site.
 *
 * This keeps the distributed artifact free of any Anthropic bytes: it says
 * "at the site matching /regex/, replace X with Y", and the applier reads the
 * original from the user's own installed binary.
 *
 * Fail-closed: every version entry carries recorded anchors + a content hash so
 * the applier can refuse an unrecognized binary rather than mis-patch it.
 *
 * NOTE: the actual regexes, replacements, and version hashes are TBD and live
 * in the project's RE workspace, not here.
 * // TODO: offsets/anchors sourced from hq/research/patch-derivation.md (RE workspace)
 */

/**
 * A single structure-anchored edit. The applier finds `find` in the target,
 * verifies it matches exactly once (see {@link expectedMatchCount}), and
 * rewrites the match to `replace`.
 */
export interface PatchEdit {
  /** Human-readable description of what this edit re-scopes. */
  readonly description: string;
  /**
   * Structure anchor: a regex that locates the allowlist-check site. Stored as
   * a source string (not a literal binary window) so no Anthropic bytes ship.
   * @example "(?<=host===)\"[^\"]+\"" // placeholder — real anchor is TBD
   */
  readonly find: string;
  /** Regex flags for {@link find} (e.g. `"m"`). */
  readonly flags?: string;
  /**
   * Replacement source. Re-scopes the predicate to the localhost/tunnel-only
   * check — it REPLACES the allowlist test, never removes it.
   */
  readonly replace: string;
  /** How many times `find` is expected to match. Anything else = drift. */
  readonly expectedMatchCount: number;
}

/** A recorded fingerprint of one known-good Claude Code binary. */
export interface BinaryAnchor {
  /** Hash algorithm used for {@link hash} (e.g. `"sha256"`). */
  readonly algorithm: "sha256";
  /** Hex digest of the pristine target file this manifest entry was derived
   *  against. Empty string = not yet recorded (placeholder). */
  readonly hash: string;
}

/** All edits + fingerprint for one specific Claude Code version. */
export interface ManifestEntry {
  /** Claude Code version this entry was derived against (e.g. `"2.1.181"`). */
  readonly claudeCodeVersion: string;
  /** Fingerprint(s) of the pristine binary, for the drift/fail-closed check. */
  readonly anchors: readonly BinaryAnchor[];
  /** The structure-anchored edits to apply. */
  readonly edits: readonly PatchEdit[];
}

/** The whole version-matrix manifest. */
export interface PatchManifest {
  /** Manifest schema version, for forward-compat. */
  readonly schemaVersion: 1;
  /** Entries keyed by Claude Code version string. */
  readonly entries: Readonly<Record<string, ManifestEntry>>;
}

/**
 * PLACEHOLDER manifest.
 *
 * The single entry below is intentionally inert: the anchor hash is empty and
 * the edit's `find`/`replace` are non-functional placeholders. It exists so the
 * applier can be wired and type-checked end-to-end. The applier's drift check
 * MUST fail against a real binary until this is populated from the RE workspace.
 *
 * // TODO: offsets/anchors sourced from hq/research/patch-derivation.md (RE workspace)
 */
export const MANIFEST: PatchManifest = {
  schemaVersion: 1,
  entries: {
    "0.0.0-PLACEHOLDER": {
      claudeCodeVersion: "0.0.0-PLACEHOLDER",
      anchors: [{ algorithm: "sha256", hash: "" }],
      edits: [
        {
          description: "Re-scope --sdk-url host allowlist to localhost/tunnel host (PLACEHOLDER)",
          find: "__CCCTL_SDK_URL_ALLOWLIST_ANCHOR__",
          replace: "__CCCTL_SDK_URL_ALLOWLIST_REPLACEMENT__",
          expectedMatchCount: 1,
        },
      ],
    },
  },
};

/** Look up the manifest entry for a detected Claude Code version. */
export function entryForVersion(version: string): ManifestEntry | undefined {
  return MANIFEST.entries[version];
}
