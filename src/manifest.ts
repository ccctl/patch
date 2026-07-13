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

/**
 * Look up the manifest entry for a detected Claude Code version.
 * @param manifest manifest to search (defaults to the built-in placeholder)
 */
export function entryForVersion(version: string, manifest: PatchManifest = MANIFEST): ManifestEntry | undefined {
  return manifest.entries[version];
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null) throw new Error(`${what} must be an object`);
  return value as Record<string, unknown>;
}

function validateAnchor(key: string, i: number, value: unknown): BinaryAnchor {
  const a = asRecord(value, `entry "${key}" anchor[${i}]`);
  if (a["algorithm"] !== "sha256") throw new Error(`entry "${key}" anchor[${i}]: algorithm must be "sha256"`);
  if (typeof a["hash"] !== "string") throw new Error(`entry "${key}" anchor[${i}]: hash must be a string`);
  return { algorithm: "sha256", hash: a["hash"] };
}

function validateEdit(key: string, i: number, value: unknown): PatchEdit {
  const ed = asRecord(value, `entry "${key}" edit[${i}]`);
  const { description, find, replace, expectedMatchCount, flags } = ed;
  if (typeof description !== "string") throw new Error(`entry "${key}" edit[${i}]: description must be a string`);
  if (typeof find !== "string") throw new Error(`entry "${key}" edit[${i}]: find must be a string`);
  if (typeof replace !== "string") throw new Error(`entry "${key}" edit[${i}]: replace must be a string`);
  if (typeof expectedMatchCount !== "number" || !Number.isInteger(expectedMatchCount) || expectedMatchCount < 0) {
    throw new Error(`entry "${key}" edit[${i}]: expectedMatchCount must be a non-negative integer`);
  }
  if (flags !== undefined && typeof flags !== "string") throw new Error(`entry "${key}" edit[${i}]: flags must be a string`);
  return flags === undefined
    ? { description, find, replace, expectedMatchCount }
    : { description, find, replace, expectedMatchCount, flags };
}

function validateEntry(key: string, value: unknown): ManifestEntry {
  const e = asRecord(value, `entry "${key}"`);
  if (typeof e["claudeCodeVersion"] !== "string") throw new Error(`entry "${key}": claudeCodeVersion must be a string`);
  if (!Array.isArray(e["anchors"])) throw new Error(`entry "${key}": anchors must be an array`);
  if (!Array.isArray(e["edits"])) throw new Error(`entry "${key}": edits must be an array`);
  return {
    claudeCodeVersion: e["claudeCodeVersion"],
    anchors: e["anchors"].map((a, i) => validateAnchor(key, i, a)),
    edits: e["edits"].map((ed, i) => validateEdit(key, i, ed)),
  };
}

/**
 * Parse + validate an external manifest JSON document (from --manifest). Throws
 * on any structural problem — fail-closed, so a malformed manifest can never be
 * silently half-applied. Enables supplying the real (uncommitted) manifest at
 * run time while the repo ships only the inert placeholder above.
 */
export function parseManifest(json: string): PatchManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (cause) {
    throw new Error(`manifest is not valid JSON: ${(cause as Error).message}`);
  }
  const obj = asRecord(raw, "manifest");
  if (obj["schemaVersion"] !== 1) {
    throw new Error(`unsupported manifest schemaVersion: ${String(obj["schemaVersion"])} (expected 1)`);
  }
  const entries = asRecord(obj["entries"], "manifest.entries");
  const validated: Record<string, ManifestEntry> = {};
  for (const [key, value] of Object.entries(entries)) {
    validated[key] = validateEntry(key, value);
  }
  return { schemaVersion: 1, entries: validated };
}
