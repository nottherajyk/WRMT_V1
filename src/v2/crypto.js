import { check } from './fields.js';

export const utf8 = new TextEncoder();
export const decoder = new TextDecoder('utf-8', { fatal: true });
export const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
export function toBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary);
}
export const fromBase64 = value => Uint8Array.from(atob(value.replace(/\s/g, '')), ch => ch.charCodeAt(0));

const magic = utf8.encode('WRMT-AES-GCM-1');
async function derive(password, salt) {
  check(crypto.subtle, 'Open this tool on HTTPS or localhost.');
  check(password.length > 0, 'Enter a password.');
  const key = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function encrypt(data, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: magic }, key, data);
  return new Uint8Array(await new Blob([magic, salt, iv, ciphertext]).arrayBuffer());
}
export async function decrypt(data, password) {
  const start = magic.length;
  check(data.length >= start + 44 && magic.every((byte, i) => data[i] === byte), 'Select an encrypted WRMT result.');
  const salt = data.slice(start, start + 16);
  const iv = data.slice(start + 16, start + 28);
  const key = await derive(password, salt);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: magic }, key, data.slice(start + 28)));
  } catch {
    throw new Error('The password is incorrect or the encrypted data was modified.');
  }
}
