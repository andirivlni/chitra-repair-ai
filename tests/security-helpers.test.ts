import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveSafeEngineUrl } from "../src/lib/cv-engine-url.ts";
import {
  extractProvidedSecret,
  timingSafeSecretMatch,
} from "../src/lib/ingest-secret.ts";
import { buildPostgresDatasourceUrl } from "../src/lib/prisma-url.ts";

describe("ingest-secret", () => {
  it("extracts custom headers before Bearer token", () => {
    const headers = new Headers({
      "x-webhook-secret": "  secret-from-header  ",
      authorization: "Bearer bearer-secret",
    });
    assert.equal(
      extractProvidedSecret(headers, ["x-webhook-secret", "x-api-key"]),
      "secret-from-header"
    );
  });

  it("extracts Authorization Bearer token case-insensitively", () => {
    const headers = new Headers({
      authorization: "bearer   my-token-123  ",
    });
    assert.equal(
      extractProvidedSecret(headers, ["x-webhook-secret"]),
      "my-token-123"
    );
  });

  it("returns null when no secret header is present", () => {
    const headers = new Headers({ "content-type": "application/json" });
    assert.equal(extractProvidedSecret(headers, ["x-webhook-secret"]), null);
  });

  it("compares secrets in constant time across matching and mismatched lengths", () => {
    assert.equal(timingSafeSecretMatch("abc123", "abc123"), true);
    assert.equal(timingSafeSecretMatch("abc123", "abc124"), false);
    assert.equal(timingSafeSecretMatch("short", "much-longer-secret"), false);
    assert.equal(timingSafeSecretMatch("", "non-empty"), false);
  });
});

describe("cv-engine-url", () => {
  it("accepts valid http/https URLs and strips trailing slashes", () => {
    assert.equal(
      resolveSafeEngineUrl("http://127.0.0.1:8000///"),
      "http://127.0.0.1:8000"
    );
    assert.equal(
      resolveSafeEngineUrl("https://cv.example.com/api/"),
      "https://cv.example.com/api"
    );
    assert.equal(resolveSafeEngineUrl(null), "http://127.0.0.1:8000");
  });

  it("rejects non-http protocols, malformed URLs, and metadata hosts", () => {
    assert.equal(resolveSafeEngineUrl("ftp://127.0.0.1:8000"), null);
    assert.equal(resolveSafeEngineUrl("javascript:alert(1)"), null);
    assert.equal(resolveSafeEngineUrl("not-a-url"), null);
    assert.equal(resolveSafeEngineUrl("http://169.254.169.254/latest"), null);
    assert.equal(
      resolveSafeEngineUrl("http://metadata.google.internal/computeMetadata"),
      null
    );
  });
});

describe("prisma-url", () => {
  it("appends Neon pool defaults without overriding existing params", () => {
    const base = "postgresql://user:pass@ep-test-pooler.neon.tech/neondb?sslmode=require";
    const tuned = buildPostgresDatasourceUrl(base);
    assert.ok(tuned);
    const parsed = new URL(tuned);
    assert.equal(parsed.searchParams.get("sslmode"), "require");
    assert.equal(parsed.searchParams.get("connection_limit"), "5");
    assert.equal(parsed.searchParams.get("connect_timeout"), "15");
    assert.equal(parsed.searchParams.get("pool_timeout"), "15");

    const custom =
      "postgresql://user:pass@localhost:5432/db?connection_limit=2&connect_timeout=5";
    const preserved = new URL(buildPostgresDatasourceUrl(custom)!);
    assert.equal(preserved.searchParams.get("connection_limit"), "2");
    assert.equal(preserved.searchParams.get("connect_timeout"), "5");
    assert.equal(preserved.searchParams.get("pool_timeout"), "15");
  });
});
