// @ts-expect-error Bun supplies this module in test runs.
import { afterEach, describe, expect, mock, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

mock.module("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useParams: () => ({}),
  usePathname: () => "/",
}))

const {
  RouteErrorView,
  isChunkLoadError,
  resolveRouteRetry,
  shouldHardReloadOnRetry,
} = await import("@/components/feedback/route-error-view")
const { OfflineRetryActions, resolveOfflineRetryAction } = await import(
  "@/components/pwa/offline-retry-actions"
)

const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator"
)

function setMockOnline(onLine: boolean) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine },
  })
}

afterEach(() => {
  if (originalNavigatorDescriptor) {
    Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor)
  }
})

describe("RouteErrorView helpers", () => {
  test("detects chunk and deployment mismatch errors", () => {
    const chunkErr = new Error("boom")
    chunkErr.name = "ChunkLoadError"
    expect(isChunkLoadError(chunkErr)).toBe(true)
    expect(isChunkLoadError(new Error("Loading chunk 42 failed"))).toBe(true)
    expect(
      isChunkLoadError(
        new Error("Failed to fetch dynamically imported module: /_next/a.js")
      )
    ).toBe(true)
    expect(
      isChunkLoadError(new Error("Importing a module script failed."))
    ).toBe(true)
    expect(isChunkLoadError(new Error("Database timeout"))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })

  test("prefers retry over unstable_retry and falls back to hard reload correctly", () => {
    const r1 = () => {}
    const r2 = () => {}
    expect(resolveRouteRetry({ retry: r1, unstable_retry: r2 })).toBe(r1)
    expect(resolveRouteRetry({ unstable_retry: r2 })).toBe(r2)
    expect(resolveRouteRetry({})).toBeUndefined()

    expect(
      shouldHardReloadOnRetry({
        error: new Error("Normal error"),
        onRetry: r1,
        retryAttempts: 0,
      })
    ).toBe(false)
    expect(
      shouldHardReloadOnRetry({
        error: new Error("Normal error"),
        onRetry: r1,
        retryAttempts: 1,
      })
    ).toBe(true)
    expect(
      shouldHardReloadOnRetry({
        error: new Error("Loading chunk 7 failed"),
        onRetry: r1,
        retryAttempts: 0,
      })
    ).toBe(true)
    expect(
      shouldHardReloadOnRetry({
        error: new Error("Normal error"),
        onRetry: undefined,
        retryAttempts: 0,
      })
    ).toBe(true)
  })
})

describe("RouteErrorView rendering", () => {
  test("renders offline fallback copy when navigator.onLine is false", () => {
    setMockOnline(false)
    const html = renderToStaticMarkup(
      <RouteErrorView
        title="Assessments could not be loaded"
        description="Default description"
        showBreadcrumbUnavailable={false}
      />
    )
    expect(html).toContain("You&#x27;re offline")
    expect(html).toContain(
      "Reconnect to the internet to load this section. Your saved work is safe."
    )
    expect(html).toContain("bg-brand-amber-soft")
    expect(html).not.toContain("Assessments could not be loaded")
  })

  test("renders title, digest reference, and secondary link when online", () => {
    setMockOnline(true)
    const err = Object.assign(new Error("Boom"), { digest: "NEXT_DIGEST_123" })
    const html = renderToStaticMarkup(
      <RouteErrorView
        error={err}
        onRetry={() => {}}
        title="Assessments could not be loaded"
        description="Your tests are safe."
        secondaryAction={{
          label: "Back to workspace",
          href: "/workspace/banking-prep-demo",
        }}
        showBreadcrumbUnavailable={false}
      />
    )
    expect(html).toContain("Assessments could not be loaded")
    expect(html).toContain("Error ref: NEXT_DIGEST_123")
    expect(html).toContain('href="/workspace/banking-prep-demo"')
    expect(html).toContain("Back to workspace")
    expect(html).toContain("Try again")
  })
})

describe("OfflineRetryActions", () => {
  test("navigates to /workspace from /offline and reloads elsewhere", () => {
    expect(resolveOfflineRetryAction("/offline")).toEqual({
      type: "navigate",
      href: "/workspace",
    })
    expect(resolveOfflineRetryAction("/workspace/demo/assessments")).toEqual({
      type: "reload",
    })
  })

  test("renders button-based retry and home link without empty href", () => {
    const html = renderToStaticMarkup(<OfflineRetryActions />)
    expect(html).toContain("Retry Connection")
    expect(html).toContain("Go to Home")
    expect(html).toContain('href="/"')
    expect(html).not.toContain('href=""')
  })
})
