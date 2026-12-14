const allowed = new Map<string, readonly string[]>([
  ["GET", ["health", "user", ".well-known/jwks.json", "verify"]],
  ["POST", ["token", "signup", "logout", "recover", "verify", "resend"]],
  ["PUT", ["user"]],
])

async function auth(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const origin = process.env.NEXT_PUBLIC_SUPABASE_URL
  const { path } = await context.params
  const operation = path.join("/")
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_CHARACTER_ARC_LOCAL_AUTH !== "1" ||
    origin !== "http://127.0.0.1:55421" ||
    !allowed.get(request.method)?.includes(operation)
  ) {
    return new Response(null, { status: 404 })
  }

  // Forward user tokens, without attaching a service key or preview cookie.
  const headers = new Headers()
  for (const key of [
    "authorization",
    "apikey",
    "content-type",
    "x-supabase-api-version",
    "x-client-info",
  ]) {
    const value = request.headers.get(key)
    if (value) headers.set(key, value)
  }
  const url = new URL(`/auth/v1/${operation}`, origin)
  url.search = new URL(request.url).search
  const upstream = await fetch(url, {
    method: request.method,
    headers,
    body: request.method === "GET" ? undefined : await request.arrayBuffer(),
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null)
  if (!upstream) return new Response(null, { status: 502 })
  const responseHeaders = new Headers({ "Cache-Control": "no-store" })
  for (const key of [
    "content-type",
    "location",
    "retry-after",
    "x-sb-error-code",
  ]) {
    const value = upstream.headers.get(key)
    if (value) responseHeaders.set(key, value)
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  })
}

export { auth as GET, auth as POST, auth as PUT }
