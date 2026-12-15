// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { NextRequest } from "next/server"

type CookieWrite = {
  name: string
  value: string
  options?: { httpOnly?: boolean; secure?: boolean }
}
let cookiesAdapter: { setAll: (items: CookieWrite[]) => void }
type ClaimsResult = { data: { claims: { sub: string } | null }; error: unknown }
const getClaims = mock(async (): Promise<ClaimsResult> => ({
  data: { claims: { sub: "user-1" } },
  error: null,
}))
mock.module("@supabase/ssr", () => ({
  createServerClient: (
    _url: unknown,
    _key: unknown,
    options: { cookies: typeof cookiesAdapter }
  ) => {
    cookiesAdapter = options.cookies
    return { auth: { getClaims } }
  },
}))
const { getCanonicalHostRedirect, refreshSupabaseSession } = await import(
  "../../lib/supabase/proxy"
)

beforeEach(() => {
  getClaims.mockReset()
  getClaims.mockResolvedValue({
    data: { claims: { sub: "user-1" } },
    error: null,
  })
})

describe("Next browser session proxy", () => {
  test("an authentication outage returns no-store 503 without a login redirect", async () => {
    getClaims.mockResolvedValue({
      data: { claims: null },
      error: { name: "AuthRetryableFetchError", status: 503 },
    })
    const result = await refreshSupabaseSession(
      new NextRequest("https://example.com/workspace")
    )
    expect(result.status).toBe(503)
    expect(result.headers.get("location")).toBeNull()
    expect(result.headers.get("cache-control")).toBe("private, no-store")
  })
  test("a rejected transport promise also returns 503 rather than clearing the identity", async () => {
    getClaims.mockRejectedValue(new TypeError("fetch failed"))
    const result = await refreshSupabaseSession(
      new NextRequest("https://example.com/workspace")
    )
    expect(result.status).toBe(503)
    expect(result.headers.get("location")).toBeNull()
  })
  test("protects direct assessment routes and preserves the next destination", async () => {
    getClaims.mockResolvedValue({ data: { claims: null }, error: null })
    const result = await refreshSupabaseSession(
      new NextRequest("https://example.com/assessments/attempt-1?resume=1")
    )
    const redirect = new URL(result.headers.get("location")!)
    expect(redirect.pathname).toBe("/login")
    expect(redirect.searchParams.get("next")).toBe(
      "/assessments/attempt-1?resume=1"
    )
    expect(result.headers.get("cache-control")).toContain("no-store")
  })
  test("keeps refreshed cookies on both request and redirect", async () => {
    const request = new NextRequest("https://example.com/workspace")
    getClaims.mockImplementationOnce(async () => {
      cookiesAdapter.setAll([
        {
          name: "sb-test",
          value: "cleared",
          options: { httpOnly: true, secure: true },
        },
      ])
      return { data: { claims: null }, error: null }
    })
    const result = await refreshSupabaseSession(request)
    expect(request.cookies.get("sb-test")?.value).toBe("cleared")
    expect(result.cookies.get("sb-test")?.value).toBe("cleared")
    expect(result.headers.get("set-cookie")).toContain("HttpOnly")
  })
  test("refreshes valid sessions and prevents private response caching", async () => {
    const result = await refreshSupabaseSession(
      new NextRequest("https://example.com/workspace/example")
    )
    expect(result.status).toBe(200)
    expect(result.headers.get("cache-control")).toBe("private, no-store")
  })
  test("allows anonymous public auth pages and fails closed on claims errors", async () => {
    getClaims.mockResolvedValue({ data: { claims: null }, error: null })
    expect(
      (
        await refreshSupabaseSession(
          new NextRequest("https://example.com/login")
        )
      ).status
    ).toBe(200)
    getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: new Error("invalid"),
    })
    expect(
      (
        await refreshSupabaseSession(
          new NextRequest("https://example.com/workspace")
        )
      ).status
    ).toBe(307)
  })
  test("prefetch with auth cookies bypasses remote getClaims call", async () => {
    const request = new NextRequest("https://example.com/workspace/assessments", {
      headers: {
        "next-router-prefetch": "1",
        cookie: "sb-app-auth-token=active-token",
      },
    })
    const result = await refreshSupabaseSession(request)
    expect(result.status).toBe(200)
    expect(result.headers.get("cache-control")).toBe("private, no-store")
    expect(getClaims).not.toHaveBeenCalled()
  })
  test("valid unexpired JWT cookie bypasses remote getClaims call", async () => {
    const payload = { sub: "user-1", exp: Math.floor(Date.now() / 1000) + 3600 }
    const token =
      "hdr." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".sig"
    const session = JSON.stringify({ access_token: token, expires_at: payload.exp })
    const cookieVal = "base64-" + Buffer.from(session).toString("base64url")

    const request = new NextRequest("https://example.com/workspace/assessments", {
      headers: {
        cookie: `sb-app-auth-token=${cookieVal}`,
      },
    })
    const result = await refreshSupabaseSession(request)
    expect(result.status).toBe(200)
    expect(result.headers.get("cache-control")).toBe("private, no-store")
    expect(getClaims).not.toHaveBeenCalled()
  })
  test("expired or near-expiry JWT cookie falls back to remote getClaims call", async () => {
    const payload = { sub: "user-1", exp: Math.floor(Date.now() / 1000) + 10 } // Only 10s left (<60s)
    const token =
      "hdr." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".sig"
    const session = JSON.stringify({ access_token: token, expires_at: payload.exp })
    const cookieVal = "base64-" + Buffer.from(session).toString("base64url")

    const request = new NextRequest("https://example.com/workspace/assessments", {
      headers: {
        cookie: `sb-app-auth-token=${cookieVal}`,
      },
    })
    const result = await refreshSupabaseSession(request)
    expect(result.status).toBe(200)
    expect(getClaims).toHaveBeenCalled()
  })

  test("marks /integrations/consent responses private, no-store", async () => {
    const response = await refreshSupabaseSession(
      new NextRequest(
        "https://example.com/integrations/consent?authorization_id=authz_01JQ9W7M"
      )
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("private, no-store")
  })

  test("canonicalizes exact www/apex sibling GET/HEAD requests preserving OAuth authorization_id and next", () => {
    const wwwRedirect = getCanonicalHostRedirect(
      new NextRequest(
        "https://www.study.example/integrations/consent?authorization_id=authz_01JQ9W7M2K8B"
      ),
      "https://study.example"
    )
    expect(wwwRedirect?.status).toBe(307)
    expect(wwwRedirect?.headers.get("location")).toBe(
      "https://study.example/integrations/consent?authorization_id=authz_01JQ9W7M2K8B"
    )
    expect(wwwRedirect?.headers.get("cache-control")).toBe("private, no-store")

    const apexToWww = getCanonicalHostRedirect(
      new NextRequest(
        "https://study.example/login?next=%2Fintegrations%2Fconsent%3Fauthorization_id%3Dauthz_1"
      ),
      "https://www.study.example"
    )
    expect(apexToWww?.status).toBe(307)
    expect(apexToWww?.headers.get("location")).toBe(
      "https://www.study.example/login?next=%2Fintegrations%2Fconsent%3Fauthorization_id%3Dauthz_1"
    )

    // Does not redirect POSTs, preview hosts, or HTTP/loopback origins.
    expect(
      getCanonicalHostRedirect(
        new NextRequest(
          "https://www.study.example/integrations/consent?authorization_id=authz_01",
          { method: "POST" }
        ),
        "https://study.example"
      )
    ).toBeNull()
    expect(
      getCanonicalHostRedirect(
        new NextRequest(
          "https://preview-123.vercel.app/integrations/consent?authorization_id=authz_01"
        ),
        "https://study.example"
      )
    ).toBeNull()
    expect(
      getCanonicalHostRedirect(
        new NextRequest("http://localhost:3000/integrations/consent"),
        "http://localhost:3000"
      )
    ).toBeNull()
  })
})
