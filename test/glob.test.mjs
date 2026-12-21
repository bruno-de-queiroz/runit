import assert from "node:assert/strict";
import { test } from "node:test";
import { hostMatches, hostOf, hostScore, validHostGlob } from "../lib/glob.mjs";

test("a wildcard stays inside one label and the last two labels stay literal", () => {
  for (const ok of ["localhost", "app.example.com", "*.example.com", "app-*.preview.*.gcp.example.com", "a-*.example.co.uk"]) assert.ok(validHostGlob(ok), ok);
  for (const bad of ["*", "*.com", "*.*.io", "example.*", "*.example.*", "App.Example.com", "a..b.com", "-a.example.com", "a b.example.com", "a/b.example.com", "", null, 5]) assert.equal(validHostGlob(bad), false, String(bad));
});

// real-looking hosts: [glob, host, matches]
const TABLE = [
  ["mc.europe-west1.gcp.example.com", "mc.europe-west1.gcp.example.com", true],
  ["*.example.com", "app.example.com", true],
  ["*.example.com", "a.b.example.com", false],
  ["*.example.com", "example.com", false],
  ["pr-*.preview.example.com", "pr-21781.preview.example.com", true],
  ["pr-*.preview.example.com", "xpr-1.preview.example.com", false],
  ["app-*.preview.*.gcp.integration.example.com", "app-21781.preview.europe-west1.gcp.integration.example.com", true],
  ["app-*.preview.*.gcp.integration.example.com", "app-21781.preview.europe-west1.gcp.integration.example.com.evil.io", false],
  ["*.example.com", "evilexample.com", false],
  ["localhost", "localhost", true],
  ["localhost", "notlocalhost", false],
  ["APP.example.com", "app.example.com", false], // an upper-case pattern is invalid
];
test("matching table", () => { for (const [g, h, want] of TABLE) assert.equal(hostMatches(g, h), want, `${g} vs ${h}`); });

test("more literal labels is more specific, and a host is lower-cased", () => {
  assert.ok(hostScore("app.example.com", "app.example.com") > hostScore("*.example.com", "app.example.com"));
  assert.ok(hostScore("pr-*.preview.example.com", "pr-1.preview.example.com") > hostScore("*.preview.example.com", "pr-1.preview.example.com"));
  assert.ok(hostMatches("app.example.com", "APP.Example.com"));
  assert.equal(hostOf("https://App.Example.com:8080/x?y=1"), "app.example.com");
  assert.equal(hostOf("not a url"), null);
});
