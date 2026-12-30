"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2Icon, PlayCircleIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function StartPracticeButton({
  href,
  label,
  pendingLabel = "Opening…",
  showIcon = true,
  variant = "default",
  size = "default",
  className,
}: {
  href: string
  label: string
  pendingLabel?: string
  showIcon?: boolean
  variant?:
    | "default"
    | "outline"
    | "secondary"
    | "ghost"
    | "destructive"
    | "link"
  size?: "default" | "sm" | "lg" | "icon" | "xs"
  className?: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function handleStart() {
    if (isPending) return
    startTransition(() => {
      router.push(href)
    })
  }

  return (
    <Button
      type="button"
      onClick={handleStart}
      disabled={isPending}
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
      ) : showIcon ? (
        <PlayCircleIcon data-icon="inline-start" aria-hidden="true" />
      ) : null}
      {isPending ? pendingLabel : label}
    </Button>
  )
}
