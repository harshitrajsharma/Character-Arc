// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import {
  settingsAncestry,
  type SettingsDraft,
} from "@/components/settings/settings-destination"
import {
  createSettingsHistoryController,
  readSettingsHistoryMarker,
  SETTINGS_HISTORY_KEY,
  type SettingsHistoryPort,
  type SettingsHistorySnapshot,
} from "@/components/settings/settings-history"

function createBrowserHistoryHarness(initialUrl = "https://app.test/workspace/demo") {
  type HistoryEntry = { state: unknown; url: string }
  const stack: HistoryEntry[] = [
    { state: { __NA: true, tree: ["workspace"] }, url: initialUrl },
  ]
  let cursor = 0
  let idCounter = 0
  let focusReturns = 0
  let snapshots: Array<SettingsHistorySnapshot | null> = []

  const port: SettingsHistoryPort = {
    getState: () => stack[cursor]?.state,
    getLocationHref: () => stack[cursor]?.url ?? initialUrl,
    getLocationPathnameWithSearch: () => {
      const u = new URL(stack[cursor]?.url ?? initialUrl)
      return `${u.pathname}${u.search}`
    },
    pushState: (state, url) => {
      stack.splice(cursor + 1)
      stack.push({ state: structuredClone(state), url })
      cursor = stack.length - 1
    },
    replaceState: (state, url) => {
      stack[cursor] = { state: structuredClone(state), url }
    },
    back: () => {
      cursor = Math.max(0, cursor - 1)
      controller.handlePopState(stack[cursor]!.state)
    },
    go: (delta: number) => {
      if (delta === 0) throw new Error("history.go(0) would reload the page")
      cursor = Math.max(0, Math.min(stack.length - 1, cursor + delta))
      controller.handlePopState(stack[cursor]!.state)
    },
    createId: () => `session-${++idCounter}`,
    onFocusReturn: () => {
      focusReturns++
    },
  }

  const controller = createSettingsHistoryController(port, (next) => {
    snapshots.push(next)
  })

  return {
    controller,
    port,
    stack,
    getCursor: () => cursor,
    setCursor: (next: number) => {
      cursor = next
    },
    getFocusReturns: () => focusReturns,
    getLatest: () => snapshots.at(-1) ?? null,
    getCurrentState: () => stack[cursor]!.state as Record<string, unknown>,
    browserBack: () => {
      cursor = Math.max(0, cursor - 1)
      controller.handlePopState(stack[cursor]!.state)
    },
    browserForward: () => {
      cursor = Math.min(stack.length - 1, cursor + 1)
      controller.handlePopState(stack[cursor]!.state)
    },
    simulateExternalPush: (url: string) => {
      stack.splice(cursor + 1)
      stack.push({ state: { __NA: true, tree: ["other"] }, url })
      cursor = stack.length - 1
    },
  }
}

describe("Settings browser history state machine", () => {
  test("computes complete logical ancestry from root down to deeply nested subject settings", () => {
    const chain = settingsAncestry({
      kind: "subject",
      examId: "exam-1",
      subjectId: "subj-1",
      section: "tests",
    })
    expect(chain).toEqual([
      { kind: "root" },
      { kind: "exams" },
      { kind: "exam", examId: "exam-1" },
      { kind: "subjects", examId: "exam-1" },
      { kind: "subject", examId: "exam-1", subjectId: "subj-1" },
      {
        kind: "subject",
        examId: "exam-1",
        subjectId: "subj-1",
        section: "tests",
      },
    ])
  })

  test("preserves Next.js router state and steps cleanly through nested Back and Forward navigation", () => {
    const h = createBrowserHistoryHarness()
    h.controller.open(
      {
        kind: "subject",
        examId: "e1",
        subjectId: "s1",
        section: "standard",
      },
      "demo"
    )

    // Base + 6 Settings entries ([0..5], cursor at 6).
    expect(h.stack.length).toBe(7)
    expect(h.getCursor()).toBe(6)
    expect(h.getCurrentState().__NA).toBe(true)
    expect(h.getLatest()?.destination).toEqual({
      kind: "subject",
      examId: "e1",
      subjectId: "s1",
      section: "standard",
    })

    // Repeated open while open does not push duplicate history entries.
    expect(h.controller.open({ kind: "root" }, "demo")).toBe(false)
    expect(h.stack.length).toBe(7)

    // Native Back steps one logical Settings level at a time.
    h.browserBack()
    expect(h.getLatest()?.destination).toEqual({
      kind: "subject",
      examId: "e1",
      subjectId: "s1",
    })
    h.browserBack()
    expect(h.getLatest()?.destination).toEqual({ kind: "subjects", examId: "e1" })
    h.browserBack()
    expect(h.getLatest()?.destination).toEqual({ kind: "exam", examId: "e1" })
    h.browserBack()
    expect(h.getLatest()?.destination).toEqual({ kind: "exams" })
    h.browserBack()
    expect(h.getLatest()?.destination).toEqual({ kind: "root" })

    // Forward moves coherently back into nested Settings.
    h.browserForward()
    expect(h.getLatest()?.destination).toEqual({ kind: "exams" })
    h.controller.back() // in-app Back returns to root
    expect(h.getLatest()?.destination).toEqual({ kind: "root" })

    // Back from root dismisses Settings onto Base app entry and restores focus.
    h.browserBack()
    expect(h.getLatest()).toBeNull()
    expect(h.getCursor()).toBe(0)
    expect(h.getFocusReturns()).toBe(1)

    // Forward onto closed Settings must NOT reopen the dialog and cleans stale marker.
    h.browserForward()
    expect(h.getLatest()).toBeNull()
    expect(readSettingsHistoryMarker(h.getCurrentState())).toBeNull()
  })

  test("explicit Close jumps directly back to Base from any depth and supports desktop Account no-op", () => {
    const h = createBrowserHistoryHarness()
    h.controller.open({ kind: "root" }, "demo")
    expect(h.getCursor()).toBe(1)

    // Desktop sidebar click on Account at root must not create duplicate history entry.
    h.controller.navigate(
      { kind: "section", section: "profile" },
      { isDesktopViewport: true }
    )
    expect(h.stack.length).toBe(2)

    // Mobile index tap on Account at root pushes section("profile").
    h.controller.navigate(
      { kind: "section", section: "profile" },
      { isDesktopViewport: false }
    )
    expect(h.stack.length).toBe(3)
    h.controller.navigate({ kind: "exams" })
    h.controller.navigate({ kind: "exam", examId: "e1" })
    expect(h.getCursor()).toBe(4)

    // Explicit Close clears the full session in one jump back to Base (0).
    h.controller.close()
    expect(h.getLatest()).toBeNull()
    expect(h.getCursor()).toBe(0)
    expect(h.getFocusReturns()).toBe(1)
  })

  test("reconciles popstate safely on unsaved changes (continue, discard, save, failed save, pending)", () => {
    const h = createBrowserHistoryHarness()
    let resetCount = 0
    const examDraft: SettingsDraft = {
      scope: "exam:e1",
      formId: "exam-form",
      dirty: true,
      pending: false,
      valid: true,
      reset: () => {
        resetCount++
      },
    }

    h.controller.open({ kind: "exam", examId: "e1" }, "demo")
    // depth 0 = root, depth 1 = exams, depth 2 = exam(e1) -> cursor = 3
    h.controller.reportDraft(examDraft)

    // Navigating within same scope (exam -> exam.pattern) preserves draft cleanly without leave prompt.
    h.controller.navigate({ kind: "exam", examId: "e1", section: "pattern" })
    expect(h.getLatest()?.leave).toBeNull()
    expect(h.getLatest()?.depth).toBe(3)

    // Simulated Browser Back to depth 2 (still exam:e1 scope) succeeds cleanly without prompt.
    h.browserBack()
    expect(h.getLatest()?.depth).toBe(2)
    expect(h.getLatest()?.leave).toBeNull()

    // Simulated Browser Back to depth 1 (exams, leaves exam:e1 scope!) while dirty:
    // history reconciles back to cursor 3 (depth 2) and shows leave confirmation!
    h.browserBack()
    expect(h.getCursor()).toBe(3)
    expect(h.getLatest()?.destination).toEqual({ kind: "exam", examId: "e1" })
    expect(h.getLatest()?.leave).toEqual({
      mode: "history",
      targetDepth: 1,
      next: { kind: "exams" },
    })

    // User selects "Continue editing" -> stays on depth 2 with dirty draft intact.
    h.controller.continueEditing()
    expect(h.getLatest()?.leave).toBeNull()
    expect(h.getCursor()).toBe(3)
    expect(resetCount).toBe(0)

    // While pending save is in-flight, Browser Back reconciles back with NO modal and NO discard.
    h.controller.reportDraft({ ...examDraft, pending: true })
    h.browserBack()
    expect(h.getCursor()).toBe(3)
    expect(h.getLatest()?.leave).toBeNull()

    // Failed save leaves destination and draft intact.
    h.controller.reportDraft({ ...examDraft, pending: false })
    h.browserBack()
    expect(h.getLatest()?.leave).not.toBeNull()
    h.controller.beginSaveAndContinue()
    h.controller.failSave()
    expect(h.getLatest()?.destination).toEqual({ kind: "exam", examId: "e1" })
    expect(h.getCursor()).toBe(3)

    // Successful "Save and continue" completes navigation cleanly to depth 1 (exams).
    h.browserBack()
    h.controller.beginSaveAndContinue()
    h.controller.completeSave()
    expect(h.getLatest()?.destination).toEqual({ kind: "exams" })
    expect(h.getCursor()).toBe(2)

    // Return to exam(e1) via Forward, edit dirty, explicit Close -> Discard closes all Settings history cleanly.
    h.browserForward()
    expect(h.getLatest()?.destination).toEqual({ kind: "exam", examId: "e1" })
    h.controller.reportDraft(examDraft)
    h.controller.close()
    expect(h.getLatest()?.leave).toEqual({ mode: "close" })
    h.controller.discardAndContinue()
    expect(resetCount).toBe(1)
    expect(h.getLatest()).toBeNull()
    expect(h.getCursor()).toBe(0)
  })

  test("strips stale markers after page reload and dismisses cleanly on route change without calling history.back", () => {
    const h = createBrowserHistoryHarness()
    h.port.replaceState(
      {
        __NA: true,
        [SETTINGS_HISTORY_KEY]: {
          sessionId: "old-pre-reload-session",
          depth: 2,
          destination: { kind: "exams" },
          originHref: "https://app.test/workspace/demo",
          originPathname: "/workspace/demo",
        },
      },
      "https://app.test/workspace/demo"
    )
    h.controller.clearStaleMarkerOnMount()
    expect(readSettingsHistoryMarker(h.getCurrentState())).toBeNull()
    expect(h.getCurrentState().__NA).toBe(true)

    h.controller.open({ kind: "exams" }, "demo")
    const openCursor = h.getCursor()
    h.simulateExternalPush("https://app.test/workspace/other")
    h.controller.dismissOnRouteChange()
    expect(h.getLatest()).toBeNull()
    expect(h.getCursor()).toBe(openCursor + 1)
  })
})
