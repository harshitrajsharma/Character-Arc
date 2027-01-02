// @ts-expect-error Bun supplies this module in test runs.
import { afterEach, describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

import {
  NavOfflineBadge,
  NavOfflineBadgeView,
  getOfflineSnapshot,
  subscribeOfflineStatus,
} from "@/components/navigation/nav-offline-badge"

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "window"
)
const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator"
)

afterEach(() => {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, "window", originalWindowDescriptor)
  } else {
    Reflect.deleteProperty(globalThis, "window")
  }
  if (originalNavigatorDescriptor) {
    Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor)
  } else {
    Reflect.deleteProperty(globalThis, "navigator")
  }
})

describe("NavOfflineBadge", () => {
  test("renders nothing on SSR / initial online state", () => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: true },
    })
    expect(getOfflineSnapshot()).toBe(false)
    expect(renderToStaticMarkup(<NavOfflineBadge />)).toBe("")
  })

  test("subscribes to online/offline events, flips snapshot, and cleans up", () => {
    const listeners = new Map<string, Set<() => void>>()
    const mockWindow = {
      addEventListener: (event: string, cb: () => void) => {
        const set = listeners.get(event) ?? new Set()
        set.add(cb)
        listeners.set(event, set)
      },
      removeEventListener: (event: string, cb: () => void) => {
        listeners.get(event)?.delete(cb)
      },
    }
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: mockWindow,
    })

    let isOnline = true
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      get: () => ({ onLine: isOnline }),
    })

    let calls = 0
    const unsubscribe = subscribeOfflineStatus(() => {
      calls += 1
    })

    expect(getOfflineSnapshot()).toBe(false)

    // Fire offline
    isOnline = false
    for (const cb of listeners.get("offline") ?? []) cb()
    expect(calls).toBe(1)
    expect(getOfflineSnapshot()).toBe(true)

    // Fire online
    isOnline = true
    for (const cb of listeners.get("online") ?? []) cb()
    expect(calls).toBe(2)
    expect(getOfflineSnapshot()).toBe(false)

    // Unsubscribe cleans up both listeners
    unsubscribe()
    expect(listeners.get("offline")?.size ?? 0).toBe(0)
    expect(listeners.get("online")?.size ?? 0).toBe(0)
  })

  test("renders muted offline pill with status semantics and data-nav-status", () => {
    const html = renderToStaticMarkup(<NavOfflineBadgeView />)
    expect(html).toContain('role="status"')
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('aria-label="You are offline"')
    expect(html).toContain("data-nav-status")
    expect(html).toContain("Offline")
    expect(html).toContain("bg-muted/50")
    expect(html).toContain("text-muted-foreground")
  })
})
