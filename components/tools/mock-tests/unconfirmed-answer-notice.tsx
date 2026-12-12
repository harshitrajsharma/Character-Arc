"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  openAttemptDraft,
  readAttemptDraftOnDevice,
} from "./attempt-draft-storage"

export function UnconfirmedAnswerNotice({ attemptId }: { attemptId: string }) {
  const [count, setCount] = useState(0)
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
    }
  }

  if (!count) return null
  return (
    <div
      className="space-y-2 rounded-lg border border-border bg-muted p-4 text-sm"
      role="status"
    >
      <p>
        {count === 1
          ? "One answer change on this device has"
          : `${count} answer changes on this device have`}{" "}
        no server confirmation. Only answers the server accepted before the
        attempt closed count toward your result.
      </p>
      <Button size="sm" variant="outline" onClick={() => void dismiss()}>
        Clear local draft
      </Button>
      {issue ? (
        <p>
          The draft is still on this device. Close any other exam tabs and
          retry.
        </p>
      ) : null}
    </div>
  )
}
