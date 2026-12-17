"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2Icon, MonitorIcon, PlayIcon } from "lucide-react"

import {
  AttemptDisplayNotice,
  useAssessmentDisplay,
} from "./attempt-display-notice"
import { canUseAssessmentDisplayNow } from "@/lib/tools/mock-tests/attempt-display"
import { Button } from "@/components/ui/button"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { cn } from "@/lib/utils"
import {
  parseSubjectTestsReturn,
  subjectTestsHref,
  withSubjectReturn,
} from "@/lib/tools/exam-prep/assessment-study-context"

export function StartAttemptButton({
  workspaceSlug,
  assessmentId,
  community,
  label = "Start test",
  variant = "default",
  size = "lg",
  className,
  returnTo,
}: {
  workspaceSlug: string
  assessmentId: string
  community?: boolean
  label?: string
  variant?:
    "default" | "outline" | "secondary" | "ghost" | "destructive" | "link"
  size?: "default" | "sm" | "lg" | "icon" | "xs"
  className?: string
  returnTo?: string | null
}) {
  const router = useRouter()
  const supported = useAssessmentDisplay()
  const [displayNotice, setDisplayNotice] = useState(false)
  const [isPending, startTransition] = useTransition()
  function handleStart() {
    if (isPending) return
    if (!canUseAssessmentDisplayNow()) {
      setDisplayNotice(true)
      return
    }
    const scope = parseSubjectTestsReturn(workspaceSlug, returnTo)
    const path = workspaceRoutes.mockTests.start(workspaceSlug, assessmentId)
    startTransition(() => {
      router.push(
        withSubjectReturn(
          community ? `${path}?community=1` : path,
          scope ? subjectTestsHref(workspaceSlug, scope) : null
        )
      )
    })
  }

  return (
    <>
      <Button
        type="button"
        onClick={handleStart}
        disabled={supported === null || isPending}
        aria-busy={isPending}
        variant={variant}
        size={size}
        className={cn(
          "disabled:pointer-events-auto disabled:cursor-wait",
          className
        )}
      >
        {isPending ? (
          <Loader2Icon
            data-icon="inline-start"
            className="animate-spin"
            aria-hidden="true"
          />
        ) : supported === false ? (
          <MonitorIcon data-icon="inline-start" aria-hidden="true" />
        ) : (
          <PlayIcon data-icon="inline-start" aria-hidden="true" />
        )}
        {isPending
          ? "Opening…"
          : supported === false
            ? "Larger screen"
            : label}
      </Button>
      <AttemptDisplayNotice
        open={displayNotice}
        onOpenChange={setDisplayNotice}
      />
    </>
  )
}
