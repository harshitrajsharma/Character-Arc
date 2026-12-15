import { z } from "zod"

/**
 * Supabase Auth OAuth 2.1 authorization_id values are provider-issued opaque
 * URL-safe identifiers, not UUIDs. Bound length and single-path-segment
 * characters because @supabase/auth-js interpolates authorizationId directly
 * into `/oauth/authorizations/${authorizationId}`.
 */
export const OAUTH_AUTHORIZATION_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"])

/**
 * Validates and returns a bounded opaque OAuth authorization identifier, or
 * null when missing, duplicated, oversized, or unsafe for URL path placement.
 */
export function parseAuthorizationId(value: unknown): string | null {
  if (typeof value !== "string") return null
  if (!OAUTH_AUTHORIZATION_ID_PATTERN.test(value)) return null
  if (/^(?:null|undefined)$/i.test(value)) return null
  return value
}

/**
 * Registered Supabase OAuth client IDs (and user/session/grant IDs) are UUIDs
 * matching Supabase Auth's client model and Prisma's uuid column.
 */
export function parseRegisteredClientId(value: unknown): string | null {
  const parsed = z.uuid().safeParse(value)
  return parsed.success ? parsed.data : null
}

/**
 * Validates provider-issued OAuth redirect targets: HTTPS for remote clients
 * and HTTP only for explicit loopback hosts, without credentials or fragments.
 */
export function parseProviderRedirectUrl(value: string): URL | null {
  try {
    const destination = new URL(value)
    const isLoopback =
      destination.protocol === "http:" &&
      loopbackHosts.has(destination.hostname)
    if (
      (!isLoopback && destination.protocol !== "https:") ||
      destination.username ||
      destination.password ||
      destination.hash
    ) {
      return null
    }
    return destination
  } catch {
    return null
  }
}

/**
 * Sanitizes an optional client-supplied homepage URI for safe reference display
 * without implying verified identity.
 */
export function parseSafeClientUri(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null
  try {
    const parsed = new URL(value.trim())
    if (
      !["https:", "http:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password
    ) {
      return null
    }
    return parsed.origin
  } catch {
    return null
  }
}
