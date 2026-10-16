import { AppError } from '@/core/errors/app-error';

/**
 * Cifrado de respaldos (§10): AES-256-GCM con clave derivada de la
 * contraseña por PBKDF2-SHA256. Usa WebCrypto (disponible en el WebView y
 * en Node), sin dependencias.
 *
 * Formato: "CTBK" | versión (1 byte) | long. encabezado (4 bytes BE) |
 *          encabezado JSON | texto cifrado (incluye la etiqueta GCM).
 */
const MAGIC = new TextEncoder().encode('CTBK');
const VERSION = 1;
export const PBKDF2_ITERATIONS = 310_000;

export interface BackupHeader {
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  createdAt: string;
  schemaVersion: number;
  device: string;
  kind: 'database' | 'config';
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptPayload(
  payload: Uint8Array,
  password: string,
  meta: Omit<BackupHeader, 'kdf' | 'iterations' | 'salt' | 'iv'>,
  iterations = PBKDF2_ITERATIONS,
): Promise<Uint8Array> {
  if (password.length < 8) throw new AppError('VALIDATION', 'La contraseña debe tener al menos 8 caracteres');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header: BackupHeader = { kdf: 'PBKDF2-SHA256', iterations, salt: b64(salt), iv: b64(iv), ...meta };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const key = await deriveKey(password, salt, iterations);
  // El encabezado va como datos asociados: si alguien lo altera, el descifrado falla.
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: headerBytes },
      key,
      payload as BufferSource,
    ),
  );
  const out = new Uint8Array(4 + 1 + 4 + headerBytes.length + cipher.length);
  out.set(MAGIC, 0);
  out[4] = VERSION;
  new DataView(out.buffer).setUint32(5, headerBytes.length);
  out.set(headerBytes, 9);
  out.set(cipher, 9 + headerBytes.length);
  return out;
}

export function readHeader(file: Uint8Array): {
  header: BackupHeader;
  headerBytes: Uint8Array;
  cipher: Uint8Array;
} {
  const magicOk = file.length > 9 && MAGIC.every((b, i) => file[i] === b);
  if (!magicOk || file[4] !== VERSION)
    throw new AppError('BACKUP', 'El archivo no es un respaldo de esta app');
  const len = new DataView(file.buffer, file.byteOffset, file.byteLength).getUint32(5);
  const headerBytes = file.slice(9, 9 + len);
  try {
    const header = JSON.parse(new TextDecoder().decode(headerBytes)) as BackupHeader;
    return { header, headerBytes, cipher: file.slice(9 + len) };
  } catch {
    throw new AppError('BACKUP', 'El respaldo está dañado');
  }
}

export async function decryptPayload(
  file: Uint8Array,
  password: string,
): Promise<{ header: BackupHeader; payload: Uint8Array }> {
  const { header, headerBytes, cipher } = readHeader(file);
  const key = await deriveKey(password, unb64(header.salt), header.iterations);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(header.iv) as BufferSource, additionalData: headerBytes as BufferSource },
      key,
      cipher as BufferSource,
    );
    return { header, payload: new Uint8Array(plain) };
  } catch {
    throw new AppError('BACKUP', 'Contraseña incorrecta o respaldo dañado');
  }
}
