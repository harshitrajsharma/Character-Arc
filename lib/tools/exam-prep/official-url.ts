/**
 * Parses a trimmed URL string and returns it only when it uses http: or https:.
 */
export function parseSafeHttpUrl(value?: string | null): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null

  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? trimmed
      : null
  } catch {
    return null
  }
}
