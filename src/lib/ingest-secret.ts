import crypto from "crypto";

export function extractProvidedSecret(
  headers: Headers,
  headerNames: readonly string[]
): string | null {
  for (const name of headerNames) {
    const value = headers.get(name)?.trim();
    if (value) return value;
  }

  const authHeader = headers.get("authorization")?.trim();
  if (authHeader && /^bearer\s+/i.test(authHeader)) {
    const token = authHeader.replace(/^bearer\s+/i, "").trim();
    if (token) return token;
  }

  return null;
}

export function timingSafeSecretMatch(
  provided: string,
  expected: string
): boolean {
  const providedDigest = crypto.createHash("sha256").update(provided).digest();
  const expectedDigest = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}
