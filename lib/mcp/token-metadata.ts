/** Never return a recoverable legacy secret through token-list DTOs. */
export function maskMcpTokenPrefix(prefix: string) {
  const bare = prefix.replace(/(?:\.{3}|…)+$/, "")
  return `${bare.slice(0, 16)}…`
}
