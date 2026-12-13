import { parseToolManifest, type ToolManifest } from "./contracts"

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`)
      .join(",")}}`
  }
  return JSON.stringify(value) ?? "null"
}

const known = new WeakMap<ToolManifest, { canonical: string; accepted?: string }>()

/** The caller reads the installation and manifest from PostgreSQL on every request. */
export function matchesTrustedManifest(stored: unknown, trusted: ToolManifest) {
  const entry = known.get(trusted) ?? { canonical: canonicalJson(trusted) }
  const serialized = JSON.stringify(stored)
  if (serialized !== undefined && serialized === entry.accepted) return true
  try {
    if (canonicalJson(parseToolManifest(stored)) !== entry.canonical) return false
    entry.accepted = serialized
    known.set(trusted, entry)
    return true
  } catch {
    return false
  }
}
