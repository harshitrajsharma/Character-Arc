"use client"

import { AlertTriangleIcon, Loader2Icon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export type DiscardDraftSource = "status" | "submission"

export async function executeDiscardDraftReload({
  source,
  isDeadlineReached,
  clearDraft,
  onReload,
  onStatusFailed,
  onSubmissionIssue,
}: {
  source: DiscardDraftSource
  isDeadlineReached: () => boolean
  clearDraft: () => Promise<boolean>
  onReload: () => void
  onStatusFailed: () => void
  onSubmissionIssue: (message: string) => void
}): Promise<"reloaded" | "aborted" | "failed"> {
  if (isDeadlineReached()) {
    return "aborted"
  }
  if (await clearDraft()) {
    onReload()
    return "reloaded"
  }
  if (source === "status") {
    onStatusFailed()
  } else {
    onSubmissionIssue(
      "The local draft could not be cleared because another exam tab holds the lock."
    )
  }
  return "failed"
}

export function DiscardDraftDialog({
  open,
  pending,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  pending: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending) onOpenChange(nextOpen)
      }}
    >
      <DialogContent
        showCloseButton={!pending}
        aria-busy={pending}
        className="flex flex-col gap-5 sm:max-w-md"
      >
        <DialogHeader className="gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink">
              <AlertTriangleIcon aria-hidden="true" className="size-4" />
            </span>
            <DialogTitle className="font-heading text-base font-semibold">
              Use server answers?
            </DialogTitle>
          </div>
          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            Discard the unsynced answers from this tab and load the answers
            saved on the server?
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="gap-2 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 rounded-full px-4 sm:min-h-9"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Keep local draft
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 rounded-full px-5 sm:min-h-9"
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? (
              <Loader2Icon
                aria-hidden="true"
                className="size-4 motion-safe:animate-spin"
              />
            ) : null}
            {pending ? "Loading server answers..." : "Use server answers"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
