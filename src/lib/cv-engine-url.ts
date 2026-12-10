const BLOCKED_HOSTS = new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "metadata.goog",
]);

export function resolveSafeEngineUrl(
  raw?: string | null,
  fallbackUrl = "http://127.0.0.1:8000"
): string | null {
  const candidate = raw?.trim() || fallbackUrl;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (BLOCKED_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}
