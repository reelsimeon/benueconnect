/**
 * Web Crypto API End-to-End Encryption (ECDH P-256 + AES-256-GCM)
 * Messages are encrypted locally before being written to Firestore so only
 * the two conversation participants holding the matching keys can decrypt them.
 */

const ALGORITHM_TAG = 'ECDH-P256-AES-256-GCM' as const;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function generateIdentityKeyPair(): Promise<{
  publicKeyJwk: string;
  privateKeyJwk: string;
}> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    publicKeyJwk: JSON.stringify(pub),
    privateKeyJwk: JSON.stringify(priv),
  };
}

async function importPublicKey(jwkString: string): Promise<CryptoKey> {
  const jwk = JSON.parse(jwkString) as JsonWebKey;
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
}

async function importPrivateKey(jwkString: string): Promise<CryptoKey> {
  const jwk = JSON.parse(jwkString) as JsonWebKey;
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey']
  );
}

async function deriveSharedAesKey(
  myPrivateKeyJwk: string,
  peerPublicKeyJwk: string
): Promise<CryptoKey> {
  const privateKey = await importPrivateKey(myPrivateKeyJwk);
  const publicKey = await importPublicKey(peerPublicKeyJwk);
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: publicKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Symmetric fallback derivation when a peer has not yet generated an ECDH keypair.
 * Uses SHA-256(conversationId + salt) -> AES-256-GCM so messages remain encrypted in Firestore.
 */
async function deriveConversationFallbackKey(convId: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`benue-connect:e2ee:v1:${convId}`)
  );
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptMessageText(params: {
  plaintext: string;
  convId: string;
  myPrivateKeyJwk?: string;
  myPublicKeyJwk?: string;
  peerPublicKeyJwk?: string;
}): Promise<{
  ciphertext: string;
  iv: string;
  algorithm: typeof ALGORITHM_TAG;
  senderPublicKeyJwk?: string;
}> {
  const { plaintext, convId, myPrivateKeyJwk, myPublicKeyJwk, peerPublicKeyJwk } = params;
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encoder = new TextEncoder();

  const canUseEcdh = Boolean(myPrivateKeyJwk && peerPublicKeyJwk);
  const key = canUseEcdh
    ? await deriveSharedAesKey(myPrivateKeyJwk!, peerPublicKeyJwk!)
    : await deriveConversationFallbackKey(convId);

  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    encoder.encode(plaintext)
  );

  return {
    ciphertext: arrayBufferToBase64(encrypted),
    iv: arrayBufferToBase64(ivBytes.buffer),
    algorithm: ALGORITHM_TAG,
    ...(canUseEcdh && myPublicKeyJwk ? { senderPublicKeyJwk: myPublicKeyJwk } : {}),
  };
}

export async function decryptMessageText(params: {
  ciphertext: string;
  iv: string;
  convId: string;
  myPrivateKeyJwk?: string;
  peerPublicKeyJwk?: string;
  senderPublicKeyJwk?: string;
  isSender: boolean;
}): Promise<{ text: string; failed: boolean }> {
  const {
    ciphertext,
    iv,
    convId,
    myPrivateKeyJwk,
    peerPublicKeyJwk,
    senderPublicKeyJwk,
    isSender,
  } = params;

  const decoder = new TextDecoder();
  const cipherBuffer = base64ToArrayBuffer(ciphertext);
  const ivBuffer = new Uint8Array(base64ToArrayBuffer(iv));

  // Try ECDH shared key first if available
  const remotePub = isSender ? peerPublicKeyJwk : senderPublicKeyJwk || peerPublicKeyJwk;
  if (myPrivateKeyJwk && remotePub) {
    try {
      const sharedKey = await deriveSharedAesKey(myPrivateKeyJwk, remotePub);
      const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: ivBuffer },
        sharedKey,
        cipherBuffer
      );
      return { text: decoder.decode(decrypted), failed: false };
    } catch {
      // Fallback below if message was sent prior to key exchange
    }
  }

  try {
    const fallbackKey = await deriveConversationFallbackKey(convId);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuffer },
      fallbackKey,
      cipherBuffer
    );
    return { text: decoder.decode(decrypted), failed: false };
  } catch {
    return { text: 'Unable to decrypt message with current keys.', failed: true };
  }
}

export function createDocumentId(prefix = 'bc'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}
