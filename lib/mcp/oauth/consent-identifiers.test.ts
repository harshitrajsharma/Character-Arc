// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import {
  parseAuthorizationId,
  parseProviderRedirectUrl,
  parseRegisteredClientId,
  parseSafeClientUri,
} from "./identifiers"

describe("MCP OAuth identifier and URL boundary parsing", () => {
  test("accepts bounded opaque Supabase authorization_id values while rejecting UUID-only assumptions", () => {
    const validOpaqueIds = [
      "authz_01JQ9W7M2K8B3P4X",
      "V1StGXR8_Z5jdHi6B-myT",
      "01JEX5W4K9M8Q2V7N3B6C1D0EF",
      "a1B2_c-9",
      "x".repeat(128),
      randomUUID(),
    ]

    for (const id of validOpaqueIds) {
      expect(parseAuthorizationId(id)).toBe(id)
    }
  })

  test("rejects missing, malformed, oversized, sentinel, or path-unsafe authorization identifiers", () => {
    const invalidIds: unknown[] = [
      undefined,
      null,
      "",
      "   ",
      "short",
      "a1B2_c-",
      "x".repeat(129),
      "null",
      "NULL",
      "undefined",
      "../admin",
      "authz/consent",
      "authz%2fconsent",
      "authz?extra=1",
      "authz#fragment",
      "authz with space",
      "authz\nnewline",
      ["authz_01JQ9W7M2K8B3P4X"],
      12345678,
    ]

    for (const candidate of invalidIds) {
      expect(parseAuthorizationId(candidate)).toBeNull()
    }
  })

  test("keeps registered client identifiers strictly UUID while authorization_id may be opaque", () => {
    const clientUuid = randomUUID()
    expect(parseRegisteredClientId(clientUuid)).toBe(clientUuid)
    expect(parseRegisteredClientId(clientUuid.toUpperCase())).toBe(
      clientUuid.toUpperCase()
    )

    for (const nonUuid of [
      "authz_01JQ9W7M2K8B3P4X",
      "V1StGXR8_Z5jdHi6B-myT",
      "",
      null,
      undefined,
      123,
    ]) {
      expect(parseRegisteredClientId(nonUuid)).toBeNull()
    }
  })

  test("permits HTTPS callbacks and explicit loopback HTTP callbacks without credentials or fragments", () => {
    expect(
      parseProviderRedirectUrl("https://claude.ai/api/mcp/auth_callback")?.href
    ).toBe("https://claude.ai/api/mcp/auth_callback")
    expect(
      parseProviderRedirectUrl(
        "https://chatgpt.com/connector_platform_oauth_redirect"
      )?.origin
    ).toBe("https://chatgpt.com")
    expect(
      parseProviderRedirectUrl("http://localhost:6274/oauth/callback")?.origin
    ).toBe("http://localhost:6274")
    expect(
      parseProviderRedirectUrl("http://127.0.0.1:8787/callback")?.origin
    ).toBe("http://127.0.0.1:8787")
    expect(parseProviderRedirectUrl("http://[::1]:54321/cb")?.origin).toBe(
      "http://[::1]:54321"
    )

    for (const unsafe of [
      "",
      "not-a-url",
      "http://assistant.example/callback",
      "http://localhost.evil.test/callback",
      "javascript:alert(1)",
      "https://user:pass@claude.ai/callback",
      "https://claude.ai/callback#fragment",
    ]) {
      expect(parseProviderRedirectUrl(unsafe)).toBeNull()
    }
  })

  test("sanitizes self-reported client URIs to origin only", () => {
    expect(parseSafeClientUri("https://claude.ai/docs/mcp")).toBe(
      "https://claude.ai"
    )
    expect(parseSafeClientUri(" http://127.0.0.1:3000/app ")).toBe(
      "http://127.0.0.1:3000"
    )

    for (const unsafe of [
      undefined,
      null,
      "",
      "   ",
      "javascript:alert(1)",
      "https://user@claude.ai",
      "not a url",
    ]) {
      expect(parseSafeClientUri(unsafe)).toBeNull()
    }
  })
})
