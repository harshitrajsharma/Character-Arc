"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import type { ProcessingState } from "@/lib/tools/mock-tests/submission-receipt"

const messages = {
  queued:
    "Your answers are saved. Grading will start as soon as a worker is available.",
  grading: "Your answers are saved and grading is in progress.",
  failed:
    "Your answers are saved. Grading needs attention. Check back after processing resumes.",
  available: "Your result is ready.",
}

export function SubmissionStatus({
  attemptId,
  initialState,
}: {
  attemptId: string
  initialState: ProcessingState
}) {
  const router = useRouter()
  const [state, setState] = useState(initialState ?? "queued")
  const [connectionIssue, setConnectionIssue] = useState(false)

  useEffect(() => {
    if (state === "failed" || state === "available") return
    const controller = new AbortController()
    let wait = 1_600
    let timer: number
    async function check() {
      if (!document.hidden && navigator.onLine) {
        try {
          const response = await fetch(
            `/api/assessment-receipts/${attemptId}`,
            { signal: controller.signal }
          )
          if (!response.ok) throw new Error("Receipt unavailable")
          const { processing } = await response.json()
          setConnectionIssue(false)
          if (processing === "available" || processing === "failed") {
            setState(processing)
            if (processing === "available") router.refresh()
            return
          }
          if (processing === "grading") setState("grading")
        } catch {
          if (!controller.signal.aborted) setConnectionIssue(true)
        }
      }
      if (controller.signal.aborted) return
      wait = Math.min(wait + 1_500, 12_000)
      timer = window.setTimeout(check, wait + Math.random() * 800)
    }
    timer = window.setTimeout(check, wait + Math.random() * 800)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [attemptId, router, state])

  useEffect(() => {
    if (initialState === "available") router.refresh()
  }, [initialState, router])

  return (
    <div className="space-y-3">
      <p role="status">{messages[state]}</p>
      {connectionIssue ? (
        <p className="text-sm text-muted-foreground">
          Live status is temporarily unavailable.
        </p>
      ) : null}
      <Button variant="outline" onClick={() => router.refresh()}>
        Check result
      </Button>
    </div>
  )
}
