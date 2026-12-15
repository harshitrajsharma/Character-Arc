import { after } from "next/server"

const WORKER_PATH = "/api/internal/assessment-worker"
const MIN_WORKER_SECRET_LENGTH = 32
export const WAKEUP_TIMEOUT_MS = 8_000
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "0.0.0.0"])

export type WorkerEnvironment = Record<string, string | undefined>

export type AssessmentWorkerWakeUpTarget = {
  url: string
  secret: string
  environment: "production" | "preview" | "local"
}

export type WakeUpDispatchResult =
  | {
      dispatched: true
      status: number
      followUpCount: number
    }
  | {
      dispatched: false
      reason: "unconfigured" | "coalesced" | "http_error" | "network_error"
      status?: number
    }

export type ScheduleWakeUpResult =
  | { scheduled: true; environment: AssessmentWorkerWakeUpTarget["environment"] }
  | { scheduled: false; reason: "unconfigured" | "outside_request_scope" }

export type WorkerWakeUpDependencies = {
  env?: WorkerEnvironment
  fetchImpl?: typeof fetch
  registerAfter?: (task: () => Promise<void> | void) => void
  logWarning?: (payload: string) => void
}

function parsePlainOrigin(raw: string | undefined): URL | null {
  const value = raw?.trim()
  if (!value) return null
  try {
    const url = new URL(value)
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      !url.hostname
    ) {
      return null
    }
    return url
  } catch {
    return null
  }
}

function parseBareHostnameOrigin(raw: string | undefined): URL | null {
  const value = raw?.trim()
  if (
    !value ||
    value.includes("://") ||
    /[/?#@\s]/.test(value)
  ) {
    return null
  }
  return parsePlainOrigin(`https://${value}`)
}

function isLoopbackHost(hostname: string) {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase())
}

/**
 * Resolves the trusted assessment worker endpoint purely from server environment
 * settings, never request headers. Enforces strict cross-environment isolation so
 * local development and preview deployments never target production workers.
 */
export function resolveAssessmentWorkerWakeUpTarget(
  environment: WorkerEnvironment = process.env
): AssessmentWorkerWakeUpTarget | null {
  const secret = environment.ASSESSMENT_WORKER_SECRET
  if (typeof secret !== "string" || secret.length < MIN_WORKER_SECRET_LENGTH) {
    return null
  }

  const isVercel = environment.VERCEL === "1"
  const vercelEnv = environment.VERCEL_ENV

  if (isVercel) {
    if (vercelEnv === "production") {
      const siteOrigin = parsePlainOrigin(environment.NEXT_PUBLIC_SITE_URL)
      if (
        !siteOrigin ||
        siteOrigin.protocol !== "https:" ||
        isLoopbackHost(siteOrigin.hostname)
      ) {
        return null
      }
      return {
        url: new URL(WORKER_PATH, siteOrigin).toString(),
        secret,
        environment: "production",
      }
    }

    if (vercelEnv === "preview") {
      const previewOrigin = parseBareHostnameOrigin(environment.VERCEL_URL)
      if (!previewOrigin || isLoopbackHost(previewOrigin.hostname)) {
        return null
      }
      // Never route preview wake-ups to production or a shared configured site origin.
      const configuredSite = parsePlainOrigin(environment.NEXT_PUBLIC_SITE_URL)
      const productionUrl = parseBareHostnameOrigin(
        environment.VERCEL_PROJECT_PRODUCTION_URL
      )
      if (
        configuredSite?.hostname.toLowerCase() ===
          previewOrigin.hostname.toLowerCase() ||
        productionUrl?.hostname.toLowerCase() ===
          previewOrigin.hostname.toLowerCase()
      ) {
        return null
      }
      return {
        url: new URL(WORKER_PATH, previewOrigin).toString(),
        secret,
        environment: "preview",
      }
    }

    return null
  }

  // Non-Vercel processes (local dev, CI, test servers) may dispatch only to loopback.
  const localOrigin = parsePlainOrigin(environment.NEXT_PUBLIC_SITE_URL)
  if (!localOrigin || !isLoopbackHost(localOrigin.hostname)) {
    return null
  }

  return {
    url: new URL(WORKER_PATH, localOrigin).toString(),
    secret,
    environment: "local",
  }
}

export function createWorkerWakeUpController() {
  let inFlight: Promise<WakeUpDispatchResult> | null = null
  let followUpPending = false

  async function sendOnce(
    target: AssessmentWorkerWakeUpTarget,
    fetchImpl: typeof fetch,
    logWarning: (payload: string) => void
  ): Promise<WakeUpDispatchResult> {
    try {
      const response = await fetchImpl(target.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${target.secret}`,
          "Content-Type": "application/json",
        },
        body: "{}",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(WAKEUP_TIMEOUT_MS),
      })
      await response.body?.cancel().catch(() => undefined)
      if (!response.ok) {
        logWarning(
          JSON.stringify({
            worker: "assessment-wakeup",
            ok: false,
            environment: target.environment,
            status: response.status,
          })
        )
        return {
          dispatched: false,
          reason: "http_error",
          status: response.status,
        }
      }
      return {
        dispatched: true,
        status: response.status,
        followUpCount: 0,
      }
    } catch (error) {
      logWarning(
        JSON.stringify({
          worker: "assessment-wakeup",
          ok: false,
          environment: target.environment,
          error: error instanceof Error ? error.name : "Error",
        })
      )
      return {
        dispatched: false,
        reason: "network_error",
      }
    }
  }

  /**
   * Dispatches an authenticated POST to `/api/internal/assessment-worker`.
   * Coalesces concurrent bursts in this process (at most one serialized follow-up
   * if another submission commits mid-flight), relying on the 30s PostgreSQL
   * recovery scheduler as the durable guarantee.
   */
  async function dispatch(
    deps: WorkerWakeUpDependencies = {}
  ): Promise<WakeUpDispatchResult> {
    const target = resolveAssessmentWorkerWakeUpTarget(deps.env ?? process.env)
    if (!target) {
      return { dispatched: false, reason: "unconfigured" }
    }

    if (inFlight) {
      followUpPending = true
      await inFlight
      return { dispatched: false, reason: "coalesced" }
    }

    const fetchImpl = deps.fetchImpl ?? fetch
    const logWarning =
      deps.logWarning ?? ((payload: string) => console.warn(payload))

    const cycle = (async (): Promise<WakeUpDispatchResult> => {
      let followUpCount = 0
      const firstResult = await sendOnce(target, fetchImpl, logWarning)
      if (followUpPending) {
        followUpPending = false
        await sendOnce(target, fetchImpl, logWarning)
        followUpCount = 1
      }
      return firstResult.dispatched
        ? { ...firstResult, followUpCount }
        : firstResult
    })()

    inFlight = cycle
    try {
      return await cycle
    } finally {
      inFlight = null
      followUpPending = false
    }
  }

  function schedule(deps: WorkerWakeUpDependencies = {}): ScheduleWakeUpResult {
    const target = resolveAssessmentWorkerWakeUpTarget(deps.env ?? process.env)
    if (!target) {
      return { scheduled: false, reason: "unconfigured" }
    }
    const registerAfter = deps.registerAfter ?? after
    try {
      registerAfter(async () => {
        await dispatch(deps)
      })
      return { scheduled: true, environment: target.environment }
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes("outside a request scope")
      ) {
        return { scheduled: false, reason: "outside_request_scope" }
      }
      throw error
    }
  }

  return { dispatch, schedule }
}

const defaultController = createWorkerWakeUpController()

export function scheduleAssessmentWorkerWakeUp(
  deps?: WorkerWakeUpDependencies
): ScheduleWakeUpResult {
  try {
    return defaultController.schedule(deps)
  } catch (error) {
    const logWarning =
      deps?.logWarning ?? ((payload: string) => console.warn(payload))
    logWarning(
      JSON.stringify({
        worker: "assessment-wakeup",
        scheduled: false,
        error: error instanceof Error ? error.name : "Error",
      })
    )
    return { scheduled: false, reason: "outside_request_scope" }
  }
}
