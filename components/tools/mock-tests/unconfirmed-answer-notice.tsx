"use client"

import { useEffect, useState } from "react"
import { AlertTriangleIcon, Trash2Icon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  openAttemptDraft,
  readAttemptDraftOnDevice,
} from "./attempt-draft-storage"

export function UnconfirmedAnswerNotice({ attemptId }: { attemptId: string }) {
  const [count, setCount] = useState(0)
  const [clearing, setClearing] = useState(false)
  const [issue, setIssue] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void readAttemptDraftOnDevice(attemptId, controller.signal)
      .then((draft) => {
        if (!controller.signal.aborted) setCount(draft?.answers.length ?? 0)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [attemptId])

  async function dismiss() {
    if (clearing) return
    setClearing(true)
    setIssue(false)
    const controller = new AbortController()
    try {
      const session = await openAttemptDraft(attemptId, controller.signal)
      if (session.kind !== "ready") {
        setIssue(true)
        return
      }
      await session.persist(null)
      setCount(0)
    } catch {
      setIssue(true)
    } finally {
      controller.abort()
      setClearing(false)
    }
  }

  if (!count) return null

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Unconfirmed local answer changes"
      className="space-y-3 rounded-2xl border border-brand-amber-line bg-brand-amber-soft/75 p-4 text-sm text-brand-amber-ink"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-brand-amber-line bg-background/80 text-brand-amber-ink">
          <AlertTriangleIcon aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-sm font-semibold text-foreground">
            Unconfirmed edits on this device
          </h2>
          <p className="text-xs leading-relaxed text-brand-amber-ink">
            {count === 1
              ? "One answer change on this device has"
              : `${count} answer changes on this device have`}{" "}
            no server confirmation. Only answers the server accepted before the
            attempt closed count toward your result.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-11">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={clearing}
          onClick={() => void dismiss()}
          className="min-h-11 rounded-full border-brand-amber-line bg-background/85 text-foreground hover:bg-background sm:min-h-9"
        >
          <Trash2Icon aria-hidden="true" className="size-3.5" />
          {clearing ? "Clearing draft..." : "Clear local draft"}
        </Button>
      </div>

      {issue ? (
        <p role="alert" className="pl-11 text-xs font-medium text-destructive">
          The draft is still on this device. Close any other exam tabs and retry.
        </p>
      ) : null}
    </section>
  )
}
