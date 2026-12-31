/**
 * Zero-dependency Web Crypto AES-256-GCM envelope encryption & decryption for Theansea Cloud Vault.
 * Format:
 *   Manifest (.enc): [4B "THNS"][16B salt][12B iv][ciphertext + 16B GCM tag] (PBKDF2-SHA256 100k)
 *   File     (.enc): [4B "THNF"][12B iv][ciphertext + 16B GCM tag]          (raw 32B AES dataKey)
 */

const MANIFEST_MAGIC = 'THNS';
const FILE_MAGIC = 'THNF';
const PBKDF2_ITERATIONS = 100000;

function readMagic(bytes) {
  if (!bytes || bytes.length < 4) return '';
  return String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
}

function writeMagic(str) {
  return new Uint8Array([str.charCodeAt(0), str.charCodeAt(1), str.charCodeAt(2), str.charCodeAt(3)]);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < u8.length; i += chunkSize) {
    const slice = u8.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

async function deriveManifestKey(password, saltBytes, usages = ['decrypt']) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(password || '')),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function encryptManifestBuffer(manifestObj, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveManifestKey(password, salt, ['encrypt']);
  const plain = new TextEncoder().encode(JSON.stringify(manifestObj));
  const ctAndTag = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(4 + 16 + 12 + ctAndTag.length);
  out.set(writeMagic(MANIFEST_MAGIC), 0);
  out.set(salt, 4);
  out.set(iv, 20);
  out.set(ctAndTag, 32);
  return out;
}

export async function decryptManifestBuffer(arrayBuffer, password) {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < 4 + 16 + 12 + 16 || readMagic(bytes) !== MANIFEST_MAGIC) {
    throw new Error('ទិន្នន័យ Cloud Vault មិនត្រឹមត្រូវ។');
  }
  const salt = bytes.slice(4, 20);
  const iv = bytes.slice(20, 32);
  const ctAndTag = bytes.slice(32);

  const key = await deriveManifestKey(password, salt, ['decrypt']);
  let plainBuf;
  try {
    plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ctAndTag);
  } catch {
    throw new Error('ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ។');
  }
  const jsonText = new TextDecoder().decode(plainBuf);
  const parsed = JSON.parse(jsonText);
  if (!parsed || (parsed.check !== 'THEANSEA_OK' && parsed.check !== 'THEANSEA_ADMIN_OK') || !parsed.dataKeyB64) {
    throw new Error('ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ។');
  }
  return parsed;
}

export async function importFileDataKey(dataKeyB64, usages = ['decrypt', 'encrypt']) {
  const raw = base64ToBytes(dataKeyB64);
  return crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function encryptFileBuffer(arrayBuffer, cryptoKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ctAndTag = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, arrayBuffer));
  const out = new Uint8Array(4 + 12 + ctAndTag.length);
  out.set(writeMagic(FILE_MAGIC), 0);
  out.set(iv, 4);
  out.set(ctAndTag, 16);
  return out;
}

export async function decryptFileBuffer(arrayBuffer, cryptoKey, mimeType = 'application/octet-stream') {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < 4 + 12 + 16 || readMagic(bytes) !== FILE_MAGIC) {
    throw new Error('ឯកសារដែលបាន Encrypt មិនត្រឹមត្រូវ។');
  }
  const iv = bytes.slice(4, 16);
  const ctAndTag = bytes.slice(16);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cryptoKey, ctAndTag);
  return new Blob([plainBuf], { type: mimeType || 'application/octet-stream' });
}
