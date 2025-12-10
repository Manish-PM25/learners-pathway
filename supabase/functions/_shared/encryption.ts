/**
 * Encryption utilities for partner credentials using AES-GCM
 * 
 * Uses the Web Crypto API (crypto.subtle) for secure encryption
 * Requires PARTNER_CREDENTIAL_KEY environment variable (base64 encoded 256-bit key)
 */

const ENCRYPTION_VERSION = 'v1';
const ALGORITHM = 'AES-GCM';
const KEY_LENGTH = 256;

/**
 * Get or generate the encryption key from environment
 */
async function getEncryptionKey(): Promise<CryptoKey> {
  const keyString = Deno.env.get('PARTNER_CREDENTIAL_KEY');
  
  if (!keyString) {
    throw new Error('PARTNER_CREDENTIAL_KEY environment variable is not set');
  }

  // Decode base64 key
  const keyData = Uint8Array.from(atob(keyString), c => c.charCodeAt(0));

  // Import the key for AES-GCM
  return await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: ALGORITHM, length: KEY_LENGTH },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt a string value
 * @param plaintext The value to encrypt
 * @returns Object containing encrypted data and IV (both base64 encoded)
 */
export async function encrypt(plaintext: string): Promise<{
  ciphertext: string;
  iv: string;
  version: string;
}> {
  if (!plaintext) {
    throw new Error('Cannot encrypt empty value');
  }

  const key = await getEncryptionKey();
  
  // Generate a random IV (12 bytes is standard for GCM)
  const iv = crypto.getRandomValues(new Uint8Array(12));
  
  // Encode plaintext as bytes
  const encoder = new TextEncoder();
  const data = encoder.encode(plaintext);
  
  // Encrypt
  const ciphertext = await crypto.subtle.encrypt(
    { name: ALGORITHM, iv },
    key,
    data
  );
  
  // Convert to base64 for storage
  const ciphertextBase64 = btoa(String.fromCharCode(...new Uint8Array(ciphertext)));
  const ivBase64 = btoa(String.fromCharCode(...iv));
  
  return {
    ciphertext: ciphertextBase64,
    iv: ivBase64,
    version: ENCRYPTION_VERSION,
  };
}

/**
 * Decrypt an encrypted value
 * @param ciphertext Base64 encoded ciphertext
 * @param iv Base64 encoded initialization vector
 * @param version Encryption version (for future compatibility)
 * @returns Decrypted plaintext string
 */
export async function decrypt(
  ciphertext: string,
  iv: string,
  version: string = ENCRYPTION_VERSION
): Promise<string> {
  if (version !== ENCRYPTION_VERSION) {
    throw new Error(`Unsupported encryption version: ${version}`);
  }

  const key = await getEncryptionKey();
  
  // Decode from base64
  const ciphertextBytes = Uint8Array.from(atob(ciphertext), c => c.charCodeAt(0));
  const ivBytes = Uint8Array.from(atob(iv), c => c.charCodeAt(0));
  
  // Decrypt
  const plaintext = await crypto.subtle.decrypt(
    { name: ALGORITHM, iv: ivBytes },
    key,
    ciphertextBytes
  );
  
  // Decode bytes to string
  const decoder = new TextDecoder();
  return decoder.decode(plaintext);
}

/**
 * Encrypt credential fields for storage
 */
export async function encryptCredentialField(value: string | null | undefined): Promise<{
  encrypted: string | null;
  iv: string | null;
} | null> {
  if (!value) {
    return null;
  }
  
  const result = await encrypt(value);
  return {
    encrypted: result.ciphertext,
    iv: result.iv,
  };
}

/**
 * Decrypt credential field from storage
 */
export async function decryptCredentialField(
  encrypted: string | null,
  iv: string | null,
  version: string = ENCRYPTION_VERSION
): Promise<string | null> {
  if (!encrypted || !iv) {
    return null;
  }
  
  return await decrypt(encrypted, iv, version);
}
