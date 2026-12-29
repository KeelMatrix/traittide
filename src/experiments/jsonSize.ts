/** UTF-8 file limits apply equally to browser files, CLI input and in-memory text. */
export function exceedsByteLimit(text: string, limit: number): boolean {
  // A UTF-16 code unit needs at most three UTF-8 bytes. Skip allocation for small files.
  return text.length > limit || (text.length * 3 > limit && new TextEncoder().encode(text).byteLength > limit);
}
