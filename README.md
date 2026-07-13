# ccctl-patch

The patcher for [ccctl](https://github.com/alexey-pelykh/ccctl). It re-scopes
Claude Code's `--sdk-url` host-allowlist check so the worker will accept a
**localhost or tunnel host**, which is what lets a self-hosted
[ccctl](https://github.com/alexey-pelykh/ccctl) control plane speak to the
worker's `stream-json` channel.

It lives in its own repository, separate from `ccctl`, for takedown-isolation.

## Posture

Three deliberate design choices define what this tool is — and is not:

### Diff, not binary

`ccctl-patch` **ships no Anthropic bytes**. It distributes only (a) an applier
CLI and (b) a **structure-anchored, minimal-context patch-manifest** that
describes a transformation — _"at the site matching `/regex/`, replace X with
Y"_ — never a fat unified diff embedding verbatim windows of the original
binary. The applier reads the original from **your own installed Claude Code
binary**; the manifest only carries anchors and the replacement.

### Replace, not null

The patch **re-scopes** the allowlist check; it never removes it. The applied
predicate permits **only** `localhost` / `127.0.0.1` / `::1` / one configured
tunnel host — every other host is rejected exactly as the stock check would
reject it. The intended replacement logic is kept as readable source in
[`src/predicate.ts`](./src/predicate.ts). There is no "allow all" path.

### npx, not npm

Run it from the repository or a release — no npm-registry package:

```bash
npx github:alexey-pelykh/ccctl-patch --tunnel-host <your-tunnel-host>
```

> Publishing to the npm registry is gated behind the project's pre-release RE
> probe + counsel — running via npx from the repo/release needs no registry.

There is intentionally **no publish config** in `package.json`.

## Fail-closed on drift

The applier **refuses to run against an unrecognized Claude Code binary**. Each
manifest entry is keyed by Claude Code version and carries a recorded hash /
anchor; before patching, the applier verifies the located binary matches. If the
version has no manifest entry, or the hash does not match, it stops and reports —
it **never silently mis-patches**. See `checkDrift` in [`src/drift.ts`](./src/drift.ts).

## Status

The applier **engine is implemented and unit-tested**: locate, version-detect,
fail-closed drift check, length-exact structure-anchored apply (with post-patch
verification), report, and backup / `--unpatch`. macOS binaries are ad-hoc
re-signed after patching. `--dry-run` shows what would change without touching
anything.

```
locate → detect-version → drift-check → backup → apply (length-exact) → re-sign → verify → report
```

The **built-in manifest is an inert placeholder** — the per-version regexes /
anchors / hashes are derived in the project's private RE workspace and are **not
committed here**, so the built-in drift check will (correctly) refuse a real
binary. Supply a populated manifest with `--manifest <path>` to patch a
recognized version. Run `npx github:alexey-pelykh/ccctl-patch --help` for the
full option list.

## Legal / personal-use disclaimer

**This is not legal advice.** `ccctl-patch` is an **unofficial** tool. It is
**not affiliated with, endorsed by, or supported by Anthropic**.

It is provided for **personal, individual use** — to let you steer **your own**
Claude Code sessions, running under **your own** paid Anthropic subscription, on
**your own** machines. It does not proxy, intercept, or reroute model traffic;
inference and billing stay on Anthropic.

Modifying the Claude Code binary may be restricted by Anthropic's Terms of
Service and/or the software's license. Using this tool is **your responsibility**
and **at your own risk**: you are responsible for reviewing and complying with
the applicable terms before running it. If you are unsure, do not run it. The
software is provided **"as is", without warranty of any kind** (see
[LICENSE](./LICENSE)).

## License

[AGPL-3.0-only](./LICENSE). Copyright (C) 2026 Oleksii PELYKH.
