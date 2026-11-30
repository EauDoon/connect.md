/** SHA-256 over UTF-8 bytes, including whitespace and line endings. */
export async function sourceFingerprint(source: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("A secure browser context is required to fingerprint the source.");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}
