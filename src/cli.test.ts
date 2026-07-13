// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

import { describe, expect, it } from "vitest";

import { parseArgs } from "./cli";

describe("parseArgs", () => {
  it("defaults to patch mode", () => {
    expect(parseArgs([])).toEqual({ unpatch: false, dryRun: false, help: false });
  });

  it("parses --binary, --manifest, and --tunnel-host", () => {
    const o = parseArgs(["--binary", "/b", "--manifest", "/m.json", "--tunnel-host", "h.ts.net"]);
    expect(o.binaryPath).toBe("/b");
    expect(o.manifestPath).toBe("/m.json");
    expect(o.tunnelHost).toBe("h.ts.net");
  });

  it("supports the short flags -b and -m", () => {
    const o = parseArgs(["-b", "/x", "-m", "/y"]);
    expect(o.binaryPath).toBe("/x");
    expect(o.manifestPath).toBe("/y");
  });

  it("parses --unpatch, --dry-run, and --help/-h", () => {
    expect(parseArgs(["--unpatch"]).unpatch).toBe(true);
    expect(parseArgs(["--dry-run"]).dryRun).toBe(true);
    expect(parseArgs(["--help"]).help).toBe(true);
    expect(parseArgs(["-h"]).help).toBe(true);
  });

  it("ignores a flag missing its value", () => {
    expect(parseArgs(["--binary"]).binaryPath).toBeUndefined();
  });
});
