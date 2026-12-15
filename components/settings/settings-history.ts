import {
  sameSettingsDestination,
  settingsAncestry,
  settingsParent,
  settingsScope,
  type SettingsDestination,
  type SettingsDraft,
} from "./settings-destination"

export const SETTINGS_HISTORY_KEY = "characterArcSettings"

export type SettingsHistoryMarker = {
  sessionId: string
  depth: number
  destination: SettingsDestination
  workspaceSlug?: string
  originHref: string
  originPathname: string
}

export type SettingsLeaveRequest =
  | { mode: "close" }
  | { mode: "push"; next: SettingsDestination }
  | {
      mode: "history"
      targetDepth: number
      next: SettingsDestination
    }

export type SettingsHistorySnapshot = {
  sessionId: string
  destination: SettingsDestination
  depth: number
  workspaceSlug?: string
  originHref: string
  originPathname: string
  leave: SettingsLeaveRequest | null
}

export type SettingsHistoryPort = {
  getState: () => unknown
  getLocationHref: () => string
  getLocationPathnameWithSearch: () => string
  pushState: (state: unknown, url: string) => void
  replaceState: (state: unknown, url: string) => void
  back: () => void
  go: (delta: number) => void
  createId: () => string
  onFocusReturn: () => void
}

export function withSettingsHistoryState(
  existingState: unknown,
  marker: SettingsHistoryMarker | null
): Record<string, unknown> {
  const base =
    existingState &&
    typeof existingState === "object" &&
    !Array.isArray(existingState)
      ? { ...(existingState as Record<string, unknown>) }
      : {}
  if (marker === null) {
    delete base[SETTINGS_HISTORY_KEY]
  } else {
    base[SETTINGS_HISTORY_KEY] = marker
  }
  return base
}

function isValidDestination(value: unknown): value is SettingsDestination {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false
  }
  const candidate = value as Record<string, unknown>
  switch (candidate.kind) {
    case "root":
    case "exams":
      return true
    case "section":
      return typeof candidate.section === "string"
    case "exam":
      return typeof candidate.examId === "string"
    case "subjects":
      return typeof candidate.examId === "string"
    case "subject":
      return (
        typeof candidate.examId === "string" &&
        typeof candidate.subjectId === "string"
      )
    default:
      return false
  }
}

export function readSettingsHistoryMarker(
  state: unknown
): SettingsHistoryMarker | null {
  if (!state || typeof state !== "object" || Array.isArray(state)) return null
  const raw = (state as Record<string, unknown>)[SETTINGS_HISTORY_KEY]
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const candidate = raw as Record<string, unknown>
  if (
    typeof candidate.sessionId !== "string" ||
    !candidate.sessionId ||
    typeof candidate.depth !== "number" ||
    !Number.isInteger(candidate.depth) ||
    candidate.depth < 0 ||
    typeof candidate.originHref !== "string" ||
    typeof candidate.originPathname !== "string" ||
    !isValidDestination(candidate.destination)
  ) {
    return null
  }
  return {
    sessionId: candidate.sessionId,
    depth: candidate.depth,
    destination: candidate.destination,
    workspaceSlug:
      typeof candidate.workspaceSlug === "string"
        ? candidate.workspaceSlug
        : undefined,
    originHref: candidate.originHref,
    originPathname: candidate.originPathname,
  }
}

type ActiveState = {
  sessionId: string
  originHref: string
  originPathname: string
  workspaceSlug?: string
  depth: number
  destination: SettingsDestination
  reconcileTargetDepth: number | null
  programmaticPop:
    | { nextDepth: number; nextDest: SettingsDestination }
    | null
  leave: SettingsLeaveRequest | null
}

/**
 * Authoritative Settings history state machine. Owns session stack push/pop,
 * Next.js history-state preservation, dirty-draft reconciliation on popstate,
 * and clean closure without leaking stale Settings entries or go(0) reloads.
 */
export function createSettingsHistoryController(
  port: SettingsHistoryPort,
  onChange: (snapshot: SettingsHistorySnapshot | null) => void
) {
  let active: ActiveState | null = null
  let draft: SettingsDraft | undefined
  let leaveAfterSave: SettingsLeaveRequest | null = null

  function snapshot(): SettingsHistorySnapshot | null {
    if (!active) return null
    return {
      sessionId: active.sessionId,
      destination: active.destination,
      depth: active.depth,
      workspaceSlug: active.workspaceSlug,
      originHref: active.originHref,
      originPathname: active.originPathname,
      leave: active.leave,
    }
  }

  function emit() {
    onChange(snapshot())
  }

  function safeGo(delta: number) {
    if (delta !== 0) {
      port.go(delta)
    }
  }

  function liveDepthForSession(sessionId: string): number | null {
    const marker = readSettingsHistoryMarker(port.getState())
    return marker && marker.sessionId === sessionId ? marker.depth : null
  }

  function hasBlockingDraft(next: SettingsDestination | null): "pending" | "dirty" | null {
    if (!active || !draft) return null
    const currentScope = settingsScope(active.destination)
    if (!currentScope || draft.scope !== currentScope) return null
    if (draft.pending) return "pending"
    if (draft.dirty && (!next || settingsScope(next) !== currentScope)) {
      return "dirty"
    }
    return null
  }

  function commitPush(next: SettingsDestination) {
    if (!active) return
    if (sameSettingsDestination(active.destination, next)) {
      active = { ...active, leave: null }
      emit()
      return
    }
    const nextDepth = active.depth + 1
    const marker: SettingsHistoryMarker = {
      sessionId: active.sessionId,
      depth: nextDepth,
      destination: next,
      workspaceSlug: active.workspaceSlug,
      originHref: active.originHref,
      originPathname: active.originPathname,
    }
    port.pushState(
      withSettingsHistoryState(port.getState(), marker),
      active.originHref
    )
    active = {
      ...active,
      depth: nextDepth,
      destination: next,
      leave: null,
      reconcileTargetDepth: null,
      programmaticPop: null,
    }
    emit()
  }

  function closeProgrammatically() {
    const previous = active
    if (!previous) return
    const liveDepth = liveDepthForSession(previous.sessionId)
    const sameOriginRoute =
      port.getLocationPathnameWithSearch() === previous.originPathname

    active = null
    draft = undefined
    leaveAfterSave = null
    emit()

    if (sameOriginRoute && liveDepth !== null) {
      safeGo(-(liveDepth + 1))
    }
    port.onFocusReturn()
  }

  function executeLeave(leave: SettingsLeaveRequest) {
    if (!active) return
    if (leave.mode === "close") {
      closeProgrammatically()
      return
    }
    if (leave.mode === "push") {
      commitPush(leave.next)
      return
    }
    const liveDepth = liveDepthForSession(active.sessionId) ?? active.depth
    if (leave.targetDepth < 0) {
      closeProgrammatically()
      return
    }
    const delta = leave.targetDepth - liveDepth
    if (delta === 0) {
      active = {
        ...active,
        depth: leave.targetDepth,
        destination: leave.next,
        leave: null,
      }
      emit()
      return
    }
    active = {
      ...active,
      leave: null,
      programmaticPop: {
        nextDepth: leave.targetDepth,
        nextDest: leave.next,
      },
    }
    safeGo(delta)
  }

  return {
    getSnapshot: snapshot,

    clearStaleMarkerOnMount() {
      const marker = readSettingsHistoryMarker(port.getState())
      if (marker && (!active || marker.sessionId !== active.sessionId)) {
        port.replaceState(
          withSettingsHistoryState(port.getState(), null),
          port.getLocationHref()
        )
      }
    },

    open(target: SettingsDestination, workspaceSlug?: string) {
      if (active) return false
      const sessionId = port.createId()
      const originHref = port.getLocationHref()
      const originPathname = port.getLocationPathnameWithSearch()
      const ancestry = settingsAncestry(target)

      for (let i = 0; i < ancestry.length; i++) {
        const marker: SettingsHistoryMarker = {
          sessionId,
          depth: i,
          destination: ancestry[i]!,
          workspaceSlug,
          originHref,
          originPathname,
        }
        port.pushState(
          withSettingsHistoryState(port.getState(), marker),
          originHref
        )
      }

      active = {
        sessionId,
        originHref,
        originPathname,
        workspaceSlug,
        depth: ancestry.length - 1,
        destination: ancestry[ancestry.length - 1]!,
        reconcileTargetDepth: null,
        programmaticPop: null,
        leave: null,
      }
      draft = undefined
      leaveAfterSave = null
      emit()
      return true
    },

    navigate(
      next: SettingsDestination | null,
      options?: { isDesktopViewport?: boolean }
    ) {
      if (!active) return
      if (
        next &&
        options?.isDesktopViewport &&
        active.destination.kind === "root" &&
        next.kind === "section" &&
        next.section === "profile"
      ) {
        return
      }
      const blocked = hasBlockingDraft(next)
      if (blocked === "pending") return
      if (blocked === "dirty") {
        active = {
          ...active,
          leave: next ? { mode: "push", next } : { mode: "close" },
        }
        emit()
        return
      }
      if (!next) {
        closeProgrammatically()
        return
      }
      commitPush(next)
    },

    back() {
      if (!active) return
      const parent = settingsParent(active.destination)
      const blocked = hasBlockingDraft(parent)
      if (blocked === "pending") return
      if (blocked === "dirty") {
        active = {
          ...active,
          leave: parent
            ? { mode: "history", targetDepth: active.depth - 1, next: parent }
            : { mode: "close" },
        }
        emit()
        return
      }
      const liveDepth = liveDepthForSession(active.sessionId)
      if (liveDepth !== null) {
        port.back()
      } else if (parent) {
        commitPush(parent)
      } else {
        closeProgrammatically()
      }
    },

    close() {
      if (!active) return
      const blocked = hasBlockingDraft(null)
      if (blocked === "pending") return
      if (blocked === "dirty") {
        active = { ...active, leave: { mode: "close" } }
        emit()
        return
      }
      closeProgrammatically()
    },

    dismissOnRouteChange() {
      if (!active) return
      active = null
      draft = undefined
      leaveAfterSave = null
      emit()
    },

    reportDraft(nextDraft: SettingsDraft) {
      draft = nextDraft
    },

    continueEditing() {
      if (!active || !active.leave) return
      active = { ...active, leave: null }
      emit()
    },

    discardAndContinue() {
      if (!active || !active.leave) return
      const leave = active.leave
      const currentDraft = draft
      draft = undefined
      currentDraft?.reset()
      executeLeave(leave)
    },

    beginSaveAndContinue() {
      if (!active || !active.leave) return null
      const leave = active.leave
      leaveAfterSave = leave
      active = { ...active, leave: null }
      emit()
      return leave
    },

    cancelSaveAndContinueValidation() {
      leaveAfterSave = null
      if (!active) return
      active = { ...active, leave: null }
      emit()
    },

    completeSave() {
      const pending = leaveAfterSave
      leaveAfterSave = null
      if (!pending || !active) return
      if (draft) {
        draft = { ...draft, dirty: false, pending: false }
      }
      executeLeave(pending)
    },

    failSave() {
      leaveAfterSave = null
    },

    handlePopState(state: unknown) {
      const marker = readSettingsHistoryMarker(state)

      if (!active) {
        // Never reopen closed or pre-refresh Settings when user navigates Forward.
        if (marker) {
          port.replaceState(
            withSettingsHistoryState(state, null),
            port.getLocationHref()
          )
        }
        return
      }

      if (port.getLocationPathnameWithSearch() !== active.originPathname) {
        active = null
        draft = undefined
        leaveAfterSave = null
        emit()
        return
      }

      if (active.reconcileTargetDepth !== null) {
        if (
          marker &&
          marker.sessionId === active.sessionId &&
          marker.depth === active.reconcileTargetDepth
        ) {
          active = { ...active, reconcileTargetDepth: null }
        }
        return
      }

      if (active.programmaticPop) {
        const expected = active.programmaticPop
        if (
          marker &&
          marker.sessionId === active.sessionId &&
          marker.depth === expected.nextDepth
        ) {
          active = {
            ...active,
            depth: marker.depth,
            destination: expected.nextDest,
            programmaticPop: null,
            leave: null,
          }
          emit()
        }
        return
      }

      const targetDepth =
        marker && marker.sessionId === active.sessionId ? marker.depth : -1
      const targetDest =
        marker && marker.sessionId === active.sessionId
          ? marker.destination
          : null

      const blocked = hasBlockingDraft(targetDest)
      if (blocked === "pending") {
        const deltaBack = active.depth - targetDepth
        active = { ...active, reconcileTargetDepth: active.depth }
        safeGo(deltaBack)
        return
      }

      if (blocked === "dirty") {
        const deltaBack = active.depth - targetDepth
        active = {
          ...active,
          reconcileTargetDepth: active.depth,
          leave: targetDest
            ? { mode: "history", targetDepth, next: targetDest }
            : { mode: "close" },
        }
        emit()
        safeGo(deltaBack)
        return
      }

      if (!targetDest) {
        active = null
        draft = undefined
        leaveAfterSave = null
        emit()
        port.onFocusReturn()
        return
      }

      active = {
        ...active,
        depth: targetDepth,
        destination: targetDest,
        leave: null,
      }
      emit()
    },
  }
}
