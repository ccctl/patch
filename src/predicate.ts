// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

/**
 * The replacement predicate.
 *
 * This is the logic the patch splices in *in place of* Claude Code's original
 * `--sdk-url` host-allowlist check. The design invariant is **replace, not
 * null**: the allowlist is re-scoped, never removed. The patched worker must
 * still reject arbitrary hosts — it only additionally permits loopback and one
 * explicitly-configured tunnel host.
 *
 * Kept here as readable, testable, first-class source so the transformation in
 * `manifest.ts` has a single documented reference for *what* it injects. The
 * exact minified form spliced into the binary is derived from this (and is
 * TBD alongside the anchors).
 */

/** Loopback hosts that are always permitted. */
export const ALWAYS_ALLOWED_HOSTS: readonly string[] = ["localhost", "127.0.0.1", "::1"];

/** Configuration for the re-scoped predicate. */
export interface PredicateConfig {
  /**
   * An optional single tunnel host to additionally permit (e.g. a Tailscale
   * MagicDNS name or a Cloudflare hostname). When unset, only loopback passes.
   */
  readonly tunnelHost?: string;
}

/**
 * Extract the bare hostname from an `--sdk-url` value.
 * Returns `undefined` for an unparseable URL (which the predicate treats as
 * disallowed — fail closed).
 */
export function hostFromSdkUrl(sdkUrl: string): string | undefined {
  try {
    return new URL(sdkUrl).hostname;
  } catch {
    return undefined;
  }
}

/**
 * The re-scoped allowlist check. Returns `true` only for loopback or the one
 * configured tunnel host; everything else is rejected exactly as the original
 * check would reject a non-allowlisted host.
 *
 * This is deliberately a pure predicate: no removal path, no wildcard, no
 * "allow all". Replace, not null.
 */
export function isSdkUrlHostAllowed(sdkUrl: string, config: PredicateConfig = {}): boolean {
  const host = hostFromSdkUrl(sdkUrl);
  if (host === undefined) {
    return false;
  }
  if (ALWAYS_ALLOWED_HOSTS.includes(host)) {
    return true;
  }
  return config.tunnelHost !== undefined && host === config.tunnelHost;
}
