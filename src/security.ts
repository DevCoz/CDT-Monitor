/** Credential field encryption. Authentication is supplied privately. */

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] as number);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

// ---------------------------------------------------------------------------
// Field encryption: AES-256-GCM, key = base64 ENCRYPTION_KEY (32 bytes)
// Stored format: `aesgcm:v1:<base64(iv+ciphertext)>` (iv = 12 random bytes).
// Empty plaintext stays empty, so "leave blank = don't change" keeps working.
// ---------------------------------------------------------------------------

const encryptionKeyCache = new Map<string, Promise<CryptoKey>>();

function getEncryptionKey(encryptionKeyB64: string | undefined): Promise<CryptoKey> {
  if (!encryptionKeyB64) {
    throw new Error(
      "ENCRYPTION_KEY is not configured: set it (base64, 32 bytes) via `wrangler secret put ENCRYPTION_KEY` before storing AccessKey secrets",
    );
  }
  const cached = encryptionKeyCache.get(encryptionKeyB64);
  if (cached) return cached;
  const promise = (async () => {
    const raw = base64ToBytes(encryptionKeyB64);
    if (raw.length !== 32) {
      throw new Error("ENCRYPTION_KEY must decode to exactly 32 bytes");
    }
    return crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  })();
  encryptionKeyCache.set(encryptionKeyB64, promise);
  return promise;
}

export async function encrypt(
  plain: string,
  encryptionKeyB64: string | undefined,
): Promise<string> {
  if (plain === null || plain === undefined || plain === "") return "";
  const key = await getEncryptionKey(encryptionKeyB64);
  const iv = randomBytes(12);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      new TextEncoder().encode(plain),
    ),
  );
  const blob = new Uint8Array(iv.length + ciphertext.length);
  blob.set(iv, 0);
  blob.set(ciphertext, iv.length);
  return `aesgcm:v1:${bytesToBase64(blob)}`;
}

export async function decrypt(
  stored: string,
  encryptionKeyB64: string | undefined,
): Promise<string> {
  if (!stored) return "";
  if (stored.startsWith("pbkdf2_sha256$")) {
    // Not a ciphertext: the admin password hash lives in the same
    // sensitive-settings path. Return it untouched so login still works.
    return stored;
  }
  if (!stored.startsWith("aesgcm:v1:")) {
    // Python `v1:` (Fernet/AESGCM, master.key) or legacy plaintext: not
    // decryptable here — see the incompatibility note at the top of file.
    throw new Error(
      "Stored secret uses the Python Docker format (v1:/master.key) and cannot be decrypted in Workers — re-enter the secret",
    );
  }
  const key = await getEncryptionKey(encryptionKeyB64);
  const raw = base64ToBytes(stored.slice("aesgcm:v1:".length));
  if (raw.length < 12 + 16) {
    throw new Error("Stored secret is too short to be a valid aesgcm:v1 value");
  }
  const iv = raw.slice(0, 12);
  const ciphertext = raw.slice(12);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    ciphertext as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

/** Render a credential safe for display / logs. */
export function mask(secret: string): string {
  if (!secret) return "";
  if (secret.length <= 8) return "*".repeat(secret.length);
  return `${secret.slice(0, 4)}${"*".repeat(6)}${secret.slice(-4)}`;
}
