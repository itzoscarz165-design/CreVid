import assert from "node:assert/strict";
import type { Request } from "express";
import { test } from "node:test";
import { isAllowedHost, isSameOrigin } from "./security.ts";

function request(host: string, origin?: string, fetchSite?: string): Request {
  const headers: Record<string, string> = { host };
  if (origin) headers.origin = origin;
  if (fetchSite) headers["sec-fetch-site"] = fetchSite;
  return { get: (name: string) => headers[name.toLowerCase()] } as Request;
}

test("local request guard allows loopback and explicit preview hosts", () => {
  assert.equal(isAllowedHost("localhost:3000"), true);
  assert.equal(isAllowedHost("127.0.0.1:3001"), true);
  assert.equal(isAllowedHost("3000-example.e2b.app"), true);
  assert.equal(isAllowedHost("attacker.example"), false);
  assert.equal(isAllowedHost(undefined), false);
});

test("local request guard accepts additional trusted hostnames only when configured", () => {
  const previous = process.env.CREVID_ALLOWED_HOSTS;
  process.env.CREVID_ALLOWED_HOSTS = "crevid.local, 192.168.1.20";
  try {
    assert.equal(isAllowedHost("crevid.local:3000"), true);
    assert.equal(isAllowedHost("192.168.1.20:3000"), true);
    assert.equal(isAllowedHost("other.local:3000"), false);
  } finally {
    if (previous === undefined) delete process.env.CREVID_ALLOWED_HOSTS;
    else process.env.CREVID_ALLOWED_HOSTS = previous;
  }
});

test("same-origin checks block cross-site and cross-origin API requests", () => {
  assert.equal(isSameOrigin(request("localhost:3000", "http://localhost:3000", "same-origin")), true);
  assert.equal(isSameOrigin(request("localhost:3000")), true);
  assert.equal(isSameOrigin(request("localhost:3000", "https://attacker.example", "cross-site")), false);
  assert.equal(isSameOrigin(request("localhost:3000", "http://localhost:3001", "same-site")), false);
  assert.equal(isSameOrigin(request("localhost:3000", "null")), false);
});
