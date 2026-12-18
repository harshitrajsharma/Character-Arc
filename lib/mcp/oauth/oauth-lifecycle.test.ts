// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign as cryptoSign,
  verify as cryptoVerify,
} from "node:crypto"
import standardWebhooks from "standardwebhooks"
import type { PrismaClient } from "@/generated/prisma/client"
import { listFirstPartyToolManifests } from "@/lib/tools/registry"
import type { OAuthProviderClient } from "./consent-service"
import { consentReturnPath } from "./consent-state"

// Generate a real EC P-256 signing key pair for ES256 JWT verification.
const { publicKey, privateKey } = generateKeyPairSync("ec", {
  namedCurve: "P-256",
})
const signingKeyId = randomUUID()
const hookSecret = `whsec_${randomBytes(32).toString("base64")}`

const SITE_ORIGIN = "https://study.example"
const AUTH_ORIGIN = "https://auth.example"
const RESOURCE = `${SITE_ORIGIN}/api/mcp`
const ISSUER = `${AUTH_ORIGIN}/auth/v1`

const userId = randomUUID()
const workspaceId = randomUUID()
const nativeManifests = listFirstPartyToolManifests()
let mockTestsVersionOverride: string | undefined

type ConnectionRow = {
  id: string
  userId: string
  clientId: string
  workspaceId: string
  clientName: string
  redirectOrigin: string
  grantVersion: string
  canWrite: boolean
  approvedAt: Date | null
  revokedAt: Date | null
  providerRevokedAt: Date | null
  lastUsedAt: Date | null
  workspace: { name: string; archivedAt: Date | null }
}

const connectionStore = new Map<string, ConnectionRow>()
const apiTokenHash = createHash("sha256")
  .update(`mcp_sec_${"a".repeat(48)}`)
  .digest("hex")
const apiKeyRaw = `mcp_sec_${"a".repeat(48)}`
const apiTokenId = randomUUID()
const createdFixtures: Array<{ title: string; source: string }> = []

const prismaModels = {
  workspaceMember: {
    findMany: async () => [
      {
        workspace: {
          id: workspaceId,
          name: "Primary Study",
          slug: "primary-study",
          kind: "PERSONAL",
        },
        role: "OWNER" as const,
      },
    ],
    findFirst: async ({
      where,
    }: {
      where: { userId?: string; workspaceId?: string }
    }) => {
      if (
        where.userId === userId &&
        (!where.workspaceId || where.workspaceId === workspaceId)
      ) {
        return { workspaceId, role: "OWNER" as const }
      }
      return null
    },
  },
  mcpConnection: {
    findUnique: async ({
      where,
    }: {
      where: {
        userId_clientId: { userId: string; clientId: string }
        grantVersion?: string
        approvedAt?: { not: null }
        revokedAt?: null
      }
    }) => {
      const key = `${where.userId_clientId.userId}:${where.userId_clientId.clientId}`
      const row = connectionStore.get(key)
      if (!row) return null
      if (where.grantVersion && row.grantVersion !== where.grantVersion) {
        return null
      }
      if (where.approvedAt?.not === null && !row.approvedAt) return null
      if (where.revokedAt === null && row.revokedAt !== null) return null
      return row
    },
    findFirst: async ({
      where,
    }: {
      where: { id?: string; userId?: string; workspaceId?: string }
    }) => {
      for (const row of connectionStore.values()) {
        if (
          row.id === where.id &&
          row.userId === where.userId &&
          row.workspaceId === where.workspaceId &&
          !row.providerRevokedAt
        ) {
          return row
        }
      }
      return null
    },
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { userId_clientId: { userId: string; clientId: string } }
      create: {
        userId: string
        clientId: string
        workspaceId: string
        clientName: string
        redirectOrigin: string
        grantVersion: string
        canWrite: boolean
      }
      update: {
        workspaceId: string
        clientName: string
        redirectOrigin: string
        grantVersion: string
        canWrite: boolean
        approvedAt: Date | null
        revokedAt: Date | null
        providerRevokedAt: Date | null
        lastUsedAt: Date | null
      }
    }) => {
      const key = `${where.userId_clientId.userId}:${where.userId_clientId.clientId}`
      const existing = connectionStore.get(key)
      const next: ConnectionRow = existing
        ? {
            ...existing,
            ...update,
            workspace: { name: "Primary Study", archivedAt: null },
          }
        : {
            id: randomUUID(),
            ...create,
            approvedAt: null,
            revokedAt: null,
            providerRevokedAt: null,
            lastUsedAt: null,
            workspace: { name: "Primary Study", archivedAt: null },
          }
      connectionStore.set(key, next)
      return next
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: {
        id?: string
        userId?: string
        clientId?: string
        grantVersion?: string
        revokedAt?: null
      }
      data: { approvedAt?: Date; revokedAt?: Date; lastUsedAt?: Date }
    }) => {
      let count = 0
      for (const [key, row] of connectionStore.entries()) {
        const matchesId = !where.id || row.id === where.id
        const matchesUser = !where.userId || row.userId === where.userId
        const matchesClient =
          !where.clientId || row.clientId === where.clientId
        const matchesGrant =
          !where.grantVersion || row.grantVersion === where.grantVersion
        const matchesRevoked =
          where.revokedAt === undefined || row.revokedAt === null
        if (
          matchesId &&
          matchesUser &&
          matchesClient &&
          matchesGrant &&
          matchesRevoked
        ) {
          connectionStore.set(key, { ...row, ...data })
          count++
        }
      }
      return { count }
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string }
      data: { providerRevokedAt?: Date }
    }) => {
      for (const [key, row] of connectionStore.entries()) {
        if (row.id === where.id) {
          const updated = { ...row, ...data }
          connectionStore.set(key, updated)
          return updated
        }
      }
      return null
    },
  },
  mcpToken: {
    findUnique: async ({ where }: { where: { keyHash: string } }) =>
      where.keyHash === apiTokenHash
        ? {
            id: apiTokenId,
            workspaceId,
            createdById: userId,
            revokedAt: null,
            lastUsedAt: null,
          }
        : null,
    update: async () => undefined,
  },
  toolInstallation: {
    findMany: async ({ where }: { where: { toolDefinition?: { key?: string } } }) =>
      nativeManifests.filter((manifest) => !where.toolDefinition?.key || where.toolDefinition.key === manifest.tool.key).map((manifest) => ({
        id: randomUUID(),
        status: "ACTIVE",
        toolDefinitionId: manifest.tool.key,
        toolDefinition: { key: manifest.tool.key, enabled: true },
        toolRelease: {
          status: "PUBLISHED",
          toolDefinitionId: manifest.tool.key,
          version: (manifest.tool.key === "core.mock-tests" && mockTestsVersionOverride) || manifest.release.version,
          manifest,
        },
        grants: manifest.defaultGrants,
      })),
  },
}

const fakePrisma = {
  ...prismaModels,
  $transaction: async <T>(
    cb: (tx: typeof prismaModels) => Promise<T>
  ): Promise<T> => cb(prismaModels),
}

function signEs256Jwt(claims: Record<string, unknown>) {
  const header = Buffer.from(
    JSON.stringify({ alg: "ES256", typ: "JWT", kid: signingKeyId })
  ).toString("base64url")
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url")
  const input = `${header}.${payload}`
  const sig = cryptoSign("sha256", Buffer.from(input), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url")
  return `${input}.${sig}`
}

function verifyEs256Jwt(token: string) {
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, sigB64] = parts
  const header = JSON.parse(
    Buffer.from(headerB64!, "base64url").toString("utf8")
  ) as { alg: string; kid: string }
  if (header.alg !== "ES256" || header.kid !== signingKeyId) return null
  const ok = cryptoVerify(
    "sha256",
    Buffer.from(`${headerB64}.${payloadB64}`),
    { key: publicKey, dsaEncoding: "ieee-p1363" },
    Buffer.from(sigB64!, "base64url")
  )
  if (!ok) return null
  const claims = JSON.parse(
    Buffer.from(payloadB64!, "base64url").toString("utf8")
  ) as Record<string, unknown>
  return { header, claims }
}

mock.module("@/lib/prisma", () => ({ prisma: fakePrisma }))
mock.module("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      getClaims: async (jwt?: string) => {
        if (!jwt) return { data: null, error: null }
        const verified = verifyEs256Jwt(jwt)
        if (!verified) {
          return {
            data: null,
            error: { name: "AuthApiError", message: "invalid", status: 401 },
          }
        }
        return { data: verified, error: null }
      },
      getUser: async () => ({ data: { user: null }, error: null }),
    },
  }),
}))
mock.module("@/lib/tools/execute-tool-action", () => ({
  hasTrustedToolActionHandler: (toolKey: string, actionKey: string) =>
    nativeManifests.some((manifest) => manifest.tool.key === toolKey && manifest.actions.some((action) => action.key === actionKey)),
  executeToolActionForPrincipal: async (
    request: {
      toolKey: string
      actionKey: string
      input: Record<string, unknown>
    },
    context: { credential?: { source: string } }
  ) => {
    if (request.actionKey === "exam.list") {
      return {
        status: "succeeded",
        result: {
          exams: createdFixtures.map((item, idx) => ({
            id: `00000000-0000-4000-8000-00000000000${idx + 1}`,
            ...item,
          })),
        },
      }
    }
    if (request.actionKey === "exam.create") {
      createdFixtures.push({
        title: String(request.input.title ?? ""),
        source: context.credential?.source ?? "unknown",
      })
      return {
        status: "succeeded",
        result: {
          id: randomUUID(),
          title: request.input.title,
        },
      }
    }
    return { status: "failed" }
  },
}))

const { GET: metadataGet } = await import(
  "@/app/.well-known/oauth-protected-resource/api/mcp/route"
)
const { POST: tokenHookPost } = await import(
  "@/app/api/internal/mcp-token-hook/route"
)
const { POST: mcpPost } = await import("@/app/api/mcp/route")
const {
  loadMcpOAuthConsent,
  decideMcpOAuthConsentWithDeps,
  revokeMcpOAuthConnectionWithDeps,
} = await import("./consent-service")

function createFakeOAuthServer(
  tokenHook: (req: Request) => Promise<Response>
) {
  const registeredClients = new Map<
    string,
    { id: string; name: string; uri: string; redirectUris: string[] }
  >()
  const pendingAuths = new Map<
    string,
    {
      authorizationId: string
      clientId: string
      redirectUri: string
      state: string
      scope: string
      codeChallenge: string
      userId: string
      status: "pending" | "approved" | "denied"
      code?: string
    }
  >()
  const authCodes = new Map<
    string,
    {
      clientId: string
      redirectUri: string
      codeChallenge: string
      userId: string
      scope: string
    }
  >()
  const refreshTokens = new Map<
    string,
    { clientId: string; userId: string; revoked: boolean }
  >()
  const revokedClients = new Set<string>()
  const webhook = new standardWebhooks.Webhook(hookSecret.replace(/^v1,/, ""))

  async function mintTokenViaHook(clientId: string | null, sub: string) {
    const now = Math.floor(Date.now() / 1000)
    const rawClaims: Record<string, unknown> = {
      sub,
      ...(clientId ? { client_id: clientId } : { client_id: null }),
      session_id: randomUUID(),
      iss: ISSUER,
      aud: "authenticated",
      role: "authenticated",
      is_anonymous: false,
      iat: now,
      exp: now + 900,
    }
    const payload = JSON.stringify({ user_id: sub, claims: rawClaims })
    const msgId = randomUUID()
    const ts = new Date()
    const hookResp = await tokenHook(
      new Request(`${SITE_ORIGIN}/api/internal/mcp-token-hook`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "webhook-id": msgId,
          "webhook-timestamp": String(Math.floor(ts.getTime() / 1000)),
          "webhook-signature": webhook.sign(msgId, ts, payload),
        },
        body: payload,
      })
    )
    expect(hookResp.status).toBe(200)
    const { claims } = (await hookResp.json()) as {
      claims: Record<string, unknown>
    }
    return {
      jwt: signEs256Jwt(claims),
      claims,
    }
  }

  return {
    registerClient(input: {
      client_name: string
      client_uri: string
      redirect_uris: string[]
    }) {
      const clientId = randomUUID()
      registeredClients.set(clientId, {
        id: clientId,
        name: input.client_name,
        uri: input.client_uri,
        redirectUris: input.redirect_uris,
      })
      return { client_id: clientId }
    },
    startAuthorization(input: {
      client_id: string
      redirect_uri: string
      state: string
      scope: string
      code_challenge: string
      code_challenge_method: "S256"
    }) {
      const client = registeredClients.get(input.client_id)
      if (!client || !client.redirectUris.includes(input.redirect_uri)) {
        throw new Error("Invalid client or redirect_uri")
      }
      // Supabase issues an opaque alphanumeric authorization_id (NOT a UUID).
      const authorizationId = `authz_${randomBytes(12).toString("base64url")}`
      pendingAuths.set(authorizationId, {
        authorizationId,
        clientId: input.client_id,
        redirectUri: input.redirect_uri,
        state: input.state,
        scope: input.scope,
        codeChallenge: input.code_challenge,
        userId,
        status: "pending",
      })
      return {
        consentUrl: `/integrations/consent?authorization_id=${authorizationId}`,
        authorizationId,
      }
    },
    async exchangeCode(input: {
      code: string
      code_verifier: string
      client_id: string
      redirect_uri: string
    }) {
      const record = authCodes.get(input.code)
      if (!record || record.clientId !== input.client_id) {
        throw new Error("invalid_grant")
      }
      authCodes.delete(input.code)
      const challenge = createHash("sha256")
        .update(input.code_verifier)
        .digest("base64url")
      if (challenge !== record.codeChallenge) {
        throw new Error("PKCE mismatch")
      }
      const { jwt, claims } = await mintTokenViaHook(
        record.clientId,
        record.userId
      )
      const refreshToken = `rt_${randomBytes(16).toString("base64url")}`
      refreshTokens.set(refreshToken, {
        clientId: record.clientId,
        userId: record.userId,
        revoked: false,
      })
      return { access_token: jwt, refresh_token: refreshToken, claims }
    },
    async refresh(refreshToken: string) {
      const record = refreshTokens.get(refreshToken)
      if (!record || record.revoked || revokedClients.has(record.clientId)) {
        throw new Error("invalid_grant")
      }
      const { jwt, claims } = await mintTokenViaHook(
        record.clientId,
        record.userId
      )
      return { access_token: jwt, claims }
    },
    async runNonOAuthLoginHook(sub: string) {
      return mintTokenViaHook(null, sub)
    },
    oauthClient: {
      getAuthorizationDetails: async (authorizationId: string) => {
        const entry = pendingAuths.get(authorizationId)
        if (!entry) {
          return {
            data: null,
            error: { name: "AuthApiError", message: "not found", status: 404 },
          }
        }
        if (entry.status !== "pending") {
          const url = new URL(entry.redirectUri)
          if (entry.status === "approved" && entry.code) {
            url.searchParams.set("code", entry.code)
          } else {
            url.searchParams.set("error", "access_denied")
          }
          url.searchParams.set("state", entry.state)
          return { data: { redirect_url: url.href }, error: null }
        }
        const client = registeredClients.get(entry.clientId)!
        return {
          data: {
            authorization_id: entry.authorizationId,
            redirect_uri: entry.redirectUri,
            scope: entry.scope,
            user: { id: entry.userId, email: "alex@example.com" },
            client: {
              id: client.id,
              name: client.name,
              uri: client.uri,
              logo_uri: "",
            },
          },
          error: null,
        }
      },
      approveAuthorization: async (authorizationId: string) => {
        const entry = pendingAuths.get(authorizationId)
        if (!entry || entry.status !== "pending") {
          return {
            data: null,
            error: { name: "AuthApiError", message: "expired", status: 410 },
          }
        }
        const code = `code_${randomBytes(12).toString("base64url")}`
        entry.status = "approved"
        entry.code = code
        authCodes.set(code, {
          clientId: entry.clientId,
          redirectUri: entry.redirectUri,
          codeChallenge: entry.codeChallenge,
          userId: entry.userId,
          scope: entry.scope,
        })
        const dest = new URL(entry.redirectUri)
        dest.searchParams.set("code", code)
        dest.searchParams.set("state", entry.state)
        return { data: { redirect_url: dest.href }, error: null }
      },
      denyAuthorization: async (authorizationId: string) => {
        const entry = pendingAuths.get(authorizationId)
        if (!entry || entry.status !== "pending") {
          return {
            data: null,
            error: { name: "AuthApiError", message: "expired", status: 410 },
          }
        }
        entry.status = "denied"
        const dest = new URL(entry.redirectUri)
        dest.searchParams.set("error", "access_denied")
        dest.searchParams.set("state", entry.state)
        return { data: { redirect_url: dest.href }, error: null }
      },
      revokeGrant: async ({ clientId }: { clientId: string }) => {
        revokedClients.add(clientId)
        for (const rt of refreshTokens.values()) {
          if (rt.clientId === clientId) rt.revoked = true
        }
        return { error: null }
      },
    } as unknown as OAuthProviderClient,
  }
}

async function mcpRpc(
  token: string,
  body: Record<string, unknown>,
  query = ""
): Promise<Response> {
  return mcpPost(
    new Request(`${RESOURCE}${query}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify(body),
    })
  )
}

async function listEveryTool(token: string, query = "") {
  const names = new Set<string>()
  const sizes: number[] = []
  let cursor: string | undefined
  do {
    expect(sizes.length).toBeLessThan(5)
    const response = await mcpRpc(
      token,
      {
        jsonrpc: "2.0",
        id: `list-${sizes.length}`,
        method: "tools/list",
        params: cursor ? { cursor } : {},
      },
      query
    )
    expect(response.status).toBe(200)
    const { result } = await response.json() as {
      result: { tools: Array<{ name: string }>; nextCursor?: string }
    }
    sizes.push(result.tools.length)
    for (const tool of result.tools) {
      expect(names.has(tool.name)).toBe(false)
      names.add(tool.name)
    }
    cursor = result.nextCursor
  } while (cursor)
  return { names: [...names], sizes }
}

describe("MCP OAuth 2.1 end-to-end protocol lifecycle", () => {
  test("exercises DCR, opaque authorization_id, auth continuity, consent read/write/deny, ES256 hook, MCP tools, refresh, revocation, and developer key compatibility", async () => {
    const overrides = {
      MCP_OAUTH_ENABLED: "1",
      MCP_OAUTH_HOOK_SECRET: hookSecret,
      NEXT_PUBLIC_SITE_URL: SITE_ORIGIN,
      NEXT_PUBLIC_SUPABASE_URL: AUTH_ORIGIN,
    }
    const previous = Object.entries(overrides).map(
      ([k]) => [k, process.env[k]] as const
    )
    Object.assign(process.env, overrides)

    try {
      const provider = createFakeOAuthServer(tokenHookPost)
      const config = () => ({
        issuer: ISSUER,
        resource: RESOURCE,
        metadata: `${SITE_ORIGIN}/.well-known/oauth-protected-resource/api/mcp`,
        hookSecret,
      })

      // 1. Protected resource discovery metadata.
      const mdResp = metadataGet()
      expect(mdResp.status).toBe(200)
      expect(await mdResp.json()).toEqual({
        resource: RESOURCE,
        resource_name: "Character Arc",
        authorization_servers: [ISSUER],
        bearer_methods_supported: ["header"],
      })

      // 2. Non-OAuth browser login claims with null client_id work cleanly through the hook.
      const loginToken = await provider.runNonOAuthLoginHook(userId)
      expect(loginToken.claims.aud).toBe("authenticated")
      expect(loginToken.claims.character_arc_mcp_grant).toBeUndefined()

      // 3. Dynamic Client Registration -> Authorization Request with opaque authorization_id.
      const dcr = provider.registerClient({
        client_name: "Claude Assistant",
        client_uri: "https://claude.ai",
        redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
      })

      // 4. Denial flow with opaque authorization_id.
      const denyVerifier = randomBytes(32).toString("base64url")
      const denyAuth = provider.startAuthorization({
        client_id: dcr.client_id,
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        state: "deny-state",
        scope: "openid email profile offline_access",
        code_challenge: createHash("sha256")
          .update(denyVerifier)
          .digest("base64url"),
        code_challenge_method: "S256",
      })
      const redirectCapture: { url?: string } = {}
      const denyForm = new FormData()
      denyForm.set("decision", "deny")
      let denyUrl = ""
      try {
        await decideMcpOAuthConsentWithDeps(denyAuth.authorizationId, denyForm, {
          getConfig: config,
          resolveClaims: async () => ({ sub: userId }),
          getOAuthClient: async () => provider.oauthClient,
          prisma: fakePrisma as unknown as PrismaClient,
          redirect: (url) => {
            redirectCapture.url = url
            throw new Error(`REDIRECT:${url}`)
          },
        })
      } catch (e) {
        denyUrl = (e as Error).message.replace(/^REDIRECT:/, "")
      }
      expect(denyUrl).toBe(
        "https://claude.ai/api/mcp/auth_callback?error=access_denied&state=deny-state"
      )

      // 5. Read-only OAuth lifecycle + unauthenticated continuity check.
      const readVerifier = randomBytes(32).toString("base64url")
      const readAuth = provider.startAuthorization({
        client_id: dcr.client_id,
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        state: "read-state",
        scope: "openid email profile offline_access",
        code_challenge: createHash("sha256")
          .update(readVerifier)
          .digest("base64url"),
        code_challenge_method: "S256",
      })
      let loginRedirect = ""
      try {
        await loadMcpOAuthConsent(readAuth.authorizationId, {
          getConfig: config,
          resolveClaims: async () => null,
          getOAuthClient: async () => provider.oauthClient,
          prisma: fakePrisma as unknown as PrismaClient,
          redirect: (url) => {
            throw new Error(`REDIRECT:${url}`)
          },
        })
      } catch (e) {
        loginRedirect = (e as Error).message.replace(/^REDIRECT:/, "")
      }
      expect(loginRedirect).toBe(
        `/login?next=${encodeURIComponent(consentReturnPath(readAuth.authorizationId))}`
      )

      // Return authenticated to consent screen with opaque authorization_id.
      const loaded = await loadMcpOAuthConsent(readAuth.authorizationId, {
        getConfig: config,
        resolveClaims: async () => ({
          sub: userId,
          email: "alex@example.com",
          user_metadata: { full_name: "Alex" },
        }),
        getOAuthClient: async () => provider.oauthClient,
        prisma: fakePrisma as unknown as PrismaClient,
        redirect: (url) => {
          throw new Error(`REDIRECT:${url}`)
        },
      })
      expect(loaded.status).toBe("ready")

      const readApproveForm = new FormData()
      readApproveForm.set("decision", "approve")
      readApproveForm.set("workspace", workspaceId)
      readApproveForm.set("mode", "read")
      let readCallback = ""
      try {
        await decideMcpOAuthConsentWithDeps(
          readAuth.authorizationId,
          readApproveForm,
          {
            getConfig: config,
            resolveClaims: async () => ({ sub: userId }),
            getOAuthClient: async () => provider.oauthClient,
            prisma: fakePrisma as unknown as PrismaClient,
            redirect: (url) => {
              throw new Error(`REDIRECT:${url}`)
            },
          }
        )
      } catch (e) {
        readCallback = (e as Error).message.replace(/^REDIRECT:/, "")
      }
      const readCode = new URL(readCallback).searchParams.get("code")!
      const readTokens = await provider.exchangeCode({
        code: readCode,
        code_verifier: readVerifier,
        client_id: dcr.client_id,
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      })
      expect(readTokens.claims.aud).toBe(RESOURCE)
      expect(typeof readTokens.claims.character_arc_mcp_grant).toBe("string")

      // Wrong audience token must be rejected with 401.
      const wrongAudJwt = signEs256Jwt({
        ...readTokens.claims,
        aud: "https://wrong.example/api/mcp",
      })
      expect(
        (
          await mcpRpc(wrongAudJwt, {
            jsonrpc: "2.0",
            id: "1",
            method: "initialize",
            params: {
              protocolVersion: "2025-11-25",
              capabilities: {},
              clientInfo: { name: "test", version: "1" },
            },
          })
        ).status
      ).toBe(401)

      // MCP initialize + initialized notification + tools/list + read success + write rejection.
      const initResp = await mcpRpc(readTokens.access_token, {
        jsonrpc: "2.0",
        id: "init-1",
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "Claude", version: "1.0" },
        },
      })
      expect(initResp.status).toBe(200)
      expect(
        (await mcpRpc(readTokens.access_token, {
          jsonrpc: "2.0",
          method: "notifications/initialized",
        })).status
      ).toBe(202)

      const { names: readToolNames, sizes: readPages } = await listEveryTool(readTokens.access_token)
      expect(readPages).toEqual([3])
      expect(readToolNames).toEqual([
        "core_exam_prep__study_query",
        "core_mock_tests__assessment_query",
        "core_mock_tests__attempt_query",
      ])
      const fullRead = await listEveryTool(readTokens.access_token, "?surface=full")
      expect(fullRead.sizes).toEqual([16])
      expect(fullRead.names).toContain("core_exam_prep__exam_list")
      expect(fullRead.names).not.toContain("core_exam_prep__exam_create")
      expect(fullRead.names).toContain("core_mock_tests__assessment_list")
      expect(fullRead.names).toContain("core_mock_tests__assessment_get_launch_url")

      const execReadResp = await mcpRpc(readTokens.access_token, {
        jsonrpc: "2.0",
        id: "call-read",
        method: "tools/call",
        params: { name: "core_exam_prep__exam_list", arguments: {} },
      })
      expect(execReadResp.status).toBe(200)
      const execReadJson = (await execReadResp.json()) as {
        result: { isError: boolean }
      }
      expect(execReadJson.result.isError).toBe(false)

      const execBlockedWriteResp = await mcpRpc(readTokens.access_token, {
        jsonrpc: "2.0",
        id: "call-write-blocked",
        method: "tools/call",
        params: {
          name: "core_exam_prep__exam_create",
          arguments: {
            title: "Should Fail",
            _idempotencyKey: "read-only-block-check",
          },
        },
      })
      const blockedJson = (await execBlockedWriteResp.json()) as {
        result: { isError: boolean; structuredContent: { code: string } }
      }
      expect(blockedJson.result.isError).toBe(true)
      expect(blockedJson.result.structuredContent.code).toBe("FORBIDDEN")
      expect(createdFixtures.length).toBe(0)

      // 6. Write client authorization, write execution, token refresh, grant revocation, and revocation enforcement.
      const writeClient = provider.registerClient({
        client_name: "Codex CLI",
        client_uri: "http://127.0.0.1:4000",
        redirect_uris: ["http://127.0.0.1:4000/callback"],
      })
      const writeVerifier = randomBytes(32).toString("base64url")
      const writeAuth = provider.startAuthorization({
        client_id: writeClient.client_id,
        redirect_uri: "http://127.0.0.1:4000/callback",
        state: "write-state",
        scope: "openid offline_access",
        code_challenge: createHash("sha256")
          .update(writeVerifier)
          .digest("base64url"),
        code_challenge_method: "S256",
      })
      const writeForm = new FormData()
      writeForm.set("decision", "approve")
      writeForm.set("workspace", workspaceId)
      writeForm.set("mode", "write")
      let writeCallback = ""
      try {
        await decideMcpOAuthConsentWithDeps(writeAuth.authorizationId, writeForm, {
          getConfig: config,
          resolveClaims: async () => ({ sub: userId }),
          getOAuthClient: async () => provider.oauthClient,
          prisma: fakePrisma as unknown as PrismaClient,
          redirect: (url) => {
            throw new Error(`REDIRECT:${url}`)
          },
        })
      } catch (e) {
        writeCallback = (e as Error).message.replace(/^REDIRECT:/, "")
      }
      const writeCode = new URL(writeCallback).searchParams.get("code")!
      const writeTokens = await provider.exchangeCode({
        code: writeCode,
        code_verifier: writeVerifier,
        client_id: writeClient.client_id,
        redirect_uri: "http://127.0.0.1:4000/callback",
      })

      const writeList = await listEveryTool(writeTokens.access_token)
      expect(writeList.sizes).toEqual([7])
      expect(writeList.names).toEqual([
        "core_exam_prep__study_create",
        "core_exam_prep__study_query",
        "core_exam_prep__topic_set_progress",
        "core_mock_tests__assessment_create",
        "core_mock_tests__assessment_query",
        "core_mock_tests__attempt_manage",
        "core_mock_tests__attempt_query",
      ])
      const fullWriteList = await listEveryTool(
        writeTokens.access_token,
        "?surface=full"
      )
      expect(fullWriteList.sizes).toEqual([26])
      expect(fullWriteList.names).toContain("core_mock_tests__attempt_record_answer")
      expect(fullWriteList.names).toContain("core_exam_prep__exam_create")
      try {
        mockTestsVersionOverride = "1.3.0"
        const stale = await listEveryTool(writeTokens.access_token)
        expect(stale.sizes).toEqual([3])
        expect(stale.names).toEqual(writeList.names.filter((name) => name.startsWith("core_exam_prep__")))
      } finally {
        mockTestsVersionOverride = undefined
      }

      const writeCallResp = await mcpRpc(writeTokens.access_token, {
        jsonrpc: "2.0",
        id: "call-write-ok",
        method: "tools/call",
        params: {
          name: "core_exam_prep__exam_create",
          arguments: {
            title: "Isolated GATE Mock Plan",
            _idempotencyKey: "write-fixture-ok-001",
          },
        },
      })
      expect(writeCallResp.status).toBe(200)
      const writeCallJson = (await writeCallResp.json()) as {
        result: { isError: boolean }
      }
      expect(writeCallJson.result.isError).toBe(false)
      expect(createdFixtures).toEqual([
        { title: "Isolated GATE Mock Plan", source: "oauth" },
      ])

      // Token refresh keeps OAuth connection working.
      const refreshed = await provider.refresh(writeTokens.refresh_token)
      expect(refreshed.claims.aud).toBe(RESOURCE)
      const refreshedRead = await mcpRpc(refreshed.access_token, {
        jsonrpc: "2.0",
        id: "call-refreshed-read",
        method: "tools/call",
        params: { name: "core_exam_prep__exam_list", arguments: {} },
      })
      expect(refreshedRead.status).toBe(200)

      // Revoke the write connection -> existing access token AND refresh fail closed.
      const writeConn = connectionStore.get(`${userId}:${writeClient.client_id}`)!
      await revokeMcpOAuthConnectionWithDeps(workspaceId, writeConn.id, {
        resolveClaims: async () => ({ sub: userId }),
        getOAuthClient: async () => provider.oauthClient,
        prisma: fakePrisma as unknown as PrismaClient,
      })
      const afterRevoke = await mcpRpc(refreshed.access_token, {
        jsonrpc: "2.0",
        id: "call-after-revoke",
        method: "tools/call",
        params: { name: "core_exam_prep__exam_list", arguments: {} },
      })
      expect(afterRevoke.status).toBe(401)
      await expect(provider.refresh(writeTokens.refresh_token)).rejects.toThrow(
        "invalid_grant"
      )

      // 7. Existing developer API key continues working independently of OAuth.
      const developerTools = await listEveryTool(apiKeyRaw)
      expect(developerTools.sizes).toEqual([40, 23])
      expect(developerTools.names).toContain("core_mock_tests__question_create")
      expect(developerTools.names).toContain("core_mock_tests__question_update")
      expect(developerTools.names).toContain("core_mock_tests__question_delete")
      expect(developerTools.names).not.toContain("core_mock_tests__attempt_record_answer")
      const fullDeveloperTools = await listEveryTool(apiKeyRaw, "?surface=full")
      expect(fullDeveloperTools.sizes).toEqual([40, 24])
      expect(fullDeveloperTools.names).toContain("core_mock_tests__attempt_record_answer")
      const devKeyResp = await mcpRpc(apiKeyRaw, {
        jsonrpc: "2.0",
        id: "dev-key-call",
        method: "tools/call",
        params: {
          name: "core_exam_prep__exam_create",
          arguments: {
            title: "Developer Key Plan",
            _idempotencyKey: "dev-key-fixture-001",
          },
        },
      })
      expect(devKeyResp.status).toBe(200)
      expect(createdFixtures[1]).toEqual({
        title: "Developer Key Plan",
        source: "developer-key",
      })
    } finally {
      for (const [k, v] of previous) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
    }
  })
})
