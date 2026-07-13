// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Oleksii PELYKH

import { describe, expect, it } from "vitest";

import { hostFromSdkUrl, isSdkUrlHostAllowed } from "./predicate";

describe("hostFromSdkUrl", () => {
  it("extracts the hostname", () => {
    expect(hostFromSdkUrl("http://localhost:4321/x")).toBe("localhost");
  });

  it("returns undefined for an unparseable url", () => {
    expect(hostFromSdkUrl("not a url")).toBeUndefined();
  });
});

describe("isSdkUrlHostAllowed", () => {
  it("permits loopback hosts", () => {
    expect(isSdkUrlHostAllowed("http://localhost:1/")).toBe(true);
    expect(isSdkUrlHostAllowed("http://127.0.0.1:1/")).toBe(true);
  });

  it("rejects arbitrary hosts (replace, not null)", () => {
    expect(isSdkUrlHostAllowed("https://api.anthropic.com/")).toBe(false);
    expect(isSdkUrlHostAllowed("https://evil.example/")).toBe(false);
  });

  it("permits exactly the configured tunnel host", () => {
    const cfg = { tunnelHost: "my-tunnel.ts.net" };
    expect(isSdkUrlHostAllowed("https://my-tunnel.ts.net/", cfg)).toBe(true);
    expect(isSdkUrlHostAllowed("https://other.ts.net/", cfg)).toBe(false);
  });

  it("rejects an unparseable url", () => {
    expect(isSdkUrlHostAllowed("::::")).toBe(false);
  });
});
