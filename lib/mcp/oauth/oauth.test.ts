// @ts-expect-error Bun supplies this module at test runtime.
import { expect, test } from "bun:test"
import { randomBytes, randomUUID } from "node:crypto"
import standardWebhooks from "standardwebhooks"
import { readMcpOAuthClaims, isOAuthCredential } from "./claims"
import { verifyTokenHookRequest } from "./token-hook"

const resource = "https://study.example/api/mcp"
const issuer = "https://auth.example/auth/v1"
const now = 1760000000
const userId = randomUUID()
const clientId = randomUUID()
const version = randomUUID()
const valid = {
  sub: userId,
  client_id: clientId,
  session_id: randomUUID(),
  character_arc_mcp_grant: version,
  iss: issuer,
  aud: resource,
  role: "authenticated",
  is_anonymous: false,
  iat: now - 10,
  exp: now + 120,
}

test("OAuth verification binds the signed token to this resource, issuer, client, session and active grant", () => {
  expect(readMcpOAuthClaims(valid, { issuer, resource }, now)).toEqual({
    userId,
    clientId,
    grantVersion: version,
  })
  for (const wrong of [
    { aud: "authenticated" },
    { aud: [resource, "https://other.example"] },
    { iss: "https://elsewhere.example/auth/v1" },
    { exp: now },
    { exp: now + 3600 },
    { client_id: null },
    { session_id: null },
    { character_arc_mcp_grant: null },
    { is_anonymous: true },
    { role: "service_role" },
  ])
    expect(
      readMcpOAuthClaims({ ...valid, ...wrong }, { issuer, resource }, now)
    ).toBeNull()
  const credential = (claims: object) =>
    `example.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`
  expect(isOAuthCredential(credential(valid))).toBe(true)
  expect(
    isOAuthCredential(credential({ aud: "authenticated", client_id: clientId }))
  ).toBe(true)
  expect(isOAuthCredential(credential({ aud: "authenticated" }))).toBe(false)
  expect(
    isOAuthCredential(credential({ aud: "authenticated", client_id: null }))
  ).toBe(false)
  expect(
    isOAuthCredential(credential({ aud: "authenticated", client_id: "" }))
  ).toBe(false)
})

test("the provider hook verifies the signed bytes, time window and identity match", () => {
  const secret = `whsec_${randomBytes(32).toString("base64")}`
  const hook = new standardWebhooks.Webhook(secret)
  const write = (claims: object, date = new Date()) => {
    const body = JSON.stringify({ user_id: userId, claims })
    const id = randomUUID()
    return {
      body,
      headers: new Headers({
        "webhook-id": id,
        "webhook-timestamp": String(Math.floor(date.getTime() / 1000)),
        "webhook-signature": hook.sign(id, date, body),
      }),
    }
  }
  const encoder = new TextEncoder()
  const event = write(valid)
  expect(
    verifyTokenHookRequest(
      encoder.encode(event.body),
      event.headers,
      `v1,${secret}`
    )
  ).toMatchObject({ user_id: userId, claims: valid })
  expect(
    verifyTokenHookRequest(
      encoder.encode(`${event.body} `),
      event.headers,
      secret
    )
  ).toBeNull()
  const expired = write(valid, new Date(Date.now() - 600_000))
  expect(
    verifyTokenHookRequest(
      encoder.encode(expired.body),
      expired.headers,
      secret
    )
  ).toBeNull()
  const mismatched = write({ ...valid, sub: randomUUID() })
  expect(
    verifyTokenHookRequest(
      encoder.encode(mismatched.body),
      mismatched.headers,
      secret
    )
  ).toBeNull()

  for (const loginClaims of [
    { sub: userId, aud: "authenticated" },
    { sub: userId, client_id: null, aud: "authenticated" },
    { sub: userId, client_id: "", aud: "authenticated" },
  ]) {
    const signedLogin = write(loginClaims)
    expect(
      verifyTokenHookRequest(
        encoder.encode(signedLogin.body),
        signedLogin.headers,
        secret
      )
    ).toMatchObject({ user_id: userId })
  }

  const badClientLogin = write({
    sub: userId,
    client_id: "not-a-uuid",
    aud: "authenticated",
  })
  expect(
    verifyTokenHookRequest(
      encoder.encode(badClientLogin.body),
      badClientLogin.headers,
      secret
    )
  ).toBeNull()
})

test("an enabled resource advertises the canonical HTTPS issuer and safe discovery challenge", async () => {
  const { GET } =
    await import("@/app/.well-known/oauth-protected-resource/api/mcp/route")
  const { mcpHttpError } = await import("../http")
  const overrides = {
    MCP_OAUTH_ENABLED: "1",
    MCP_OAUTH_HOOK_SECRET: "mock-signature-secret",
    NEXT_PUBLIC_SITE_URL: "https://study.example",
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example",
  }
  const previous = Object.entries(overrides).map(
    ([name]) => [name, process.env[name]] as const
  )
  try {
    Object.assign(process.env, overrides)
    const response = GET()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      resource,
      resource_name: "Character Arc",
      authorization_servers: [issuer],
      bearer_methods_supported: ["header"],
    })
    const challenge = mcpHttpError(
      new Request(resource),
      401,
      -32001,
      "Authentication required"
    )
    expect(challenge.headers.get("WWW-Authenticate")).toContain(
      'resource_metadata="https://study.example/.well-known/oauth-protected-resource/api/mcp"'
    )
    process.env.MCP_OAUTH_ENABLED = "0"
    expect(GET().status).toBe(404)
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
})
