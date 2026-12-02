export const VAULT_MAGIC = new TextEncoder().encode('MONIFY01')
export const MAX_ARCHIVE = 4 * 1024 * 1024
export const VAULT_QUOTA = 64 * 1024 * 1024
export const CHAIN_LIMIT = 16 * 1024
export const HEADER = VAULT_MAGIC.length + 16 + 12

export function isArchive(bytes: Uint8Array) {
  return bytes.length >= HEADER + 16 + 2 && bytes.length <= MAX_ARCHIVE &&
    VAULT_MAGIC.every((byte, i) => bytes[i] === byte)
}
