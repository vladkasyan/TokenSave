const DEFAULT_ENCRYPTION_SECRET = "tokensave-dev-aes-encryption-key-change-in-prod-32";
const DEFAULT_INTERNAL_SECRET = "tokensave-dev-internal-ingest-secret";

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;

  for (let i = 0; i < maxLen; i++) {
    const aByte = i < aBytes.length ? aBytes[i] : 0;
    const bByte = i < bBytes.length ? bBytes[i] : 0;
    diff |= aByte ^ bByte;
  }

  return diff === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toHex(digest);
}

export function getInternalSecret(): string {
  const raw = (
    process.env.INTERNAL_INGEST_SECRET ||
    process.env.AUTH_SECRET ||
    ""
  ).trim();

  if (
    process.env.NODE_ENV === "production" &&
    (!raw || raw === DEFAULT_INTERNAL_SECRET || raw.length < 16)
  ) {
    throw new Error(
      "INTERNAL_INGEST_SECRET or AUTH_SECRET is required in production (min 16 characters)."
    );
  }

  return raw || DEFAULT_INTERNAL_SECRET;
}

async function getAesKey(): Promise<CryptoKey> {
  const raw = (
    process.env.ENCRYPTION_KEY ||
    process.env.ENCRYPTION_SECRET ||
    ""
  ).trim();

  if (
    process.env.NODE_ENV === "production" &&
    (!raw || raw === DEFAULT_ENCRYPTION_SECRET || raw.length < 16)
  ) {
    throw new Error(
      "ENCRYPTION_KEY is required in production (min 16 characters)."
    );
  }

  const secret = raw || DEFAULT_ENCRYPTION_SECRET;
  const secretBytes = new TextEncoder().encode(secret);
  const keyMaterial = await crypto.subtle.digest("SHA-256", secretBytes);
  return crypto.subtle.importKey("raw", keyMaterial, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptSecret(plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getAesKey();
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );
  return `${toHex(iv)}:${toHex(ciphertext)}`;
}

export async function decryptSecret(payload: string): Promise<string | null> {
  try {
    const [ivHex, cipherHex] = payload.split(":");
    if (!ivHex || !cipherHex) return null;
    const key = await getAesKey();
    const iv = fromHex(ivHex);
    const cipherBytes = fromHex(cipherHex);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      cipherBytes as BufferSource
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return null;
  }
}

export function generateRandomHex(byteLength = 16): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return toHex(bytes);
}

export function maskApiKey(rawKey: string): string {
  if (rawKey.length <= 16) return `${rawKey.slice(0, 8)}...`;
  return `${rawKey.slice(0, 12)}...${rawKey.slice(-4)}`;
}
