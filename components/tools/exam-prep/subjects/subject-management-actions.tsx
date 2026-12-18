"use client"

import { useId, useRef, useState, useTransition, type FormEvent } from "react"
import {
  EllipsisVerticalIcon,
  Loader2Icon,
  PencilIcon,
  Trash2Icon,
  UnlinkIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { createIdempotencyKey } from "@/lib/forms/idempotency-key"
import {
  deleteSubjectAction,
  detachSubjectAction,
  updateSubjectAction,
} from "@/lib/tools/exam-prep/actions/subject-actions"

export type SubjectManagementItem = {
  id: string
  name: string
  summary?: string | null
  weightage: number
  revision?: number
}

export function SubjectManagementActions({
  workspaceSlug,
  examId,
  subject,
  variant = "card",
  onRemovedOrDeleted,
}: {
  workspaceSlug: string
  examId: string
  subject: SubjectManagementItem
  variant?: "card" | "header"
  onRemovedOrDeleted?: () => void
}) {
  const titleId = useId()
  const summaryId = useId()
  const weightageId = useId()
  const titleInputRef = useRef<HTMLInputElement>(null)
  const weightageInputRef = useRef<HTMLInputElement>(null)

  const [operation, setOperation] = useState<
    "edit" | "detach" | "delete" | null
  >(null)
  const [title, setTitle] = useState(subject.name)
  const [summary, setSummary] = useState(subject.summary ?? "")
  const [weightage, setWeightage] = useState(String(subject.weightage ?? 0))
  const [error, setError] = useState("")
  const [activeTip, setActiveTip] = useState<
    "edit" | "detach" | "delete" | null
  >(null)
  const [pending, startTransition] = useTransition()

  function open(next: "edit" | "detach" | "delete") {
    setActiveTip(null)
    setTitle(subject.name)
    setSummary(subject.summary ?? "")
    setWeightage(String(subject.weightage ?? 0))
    setError("")
    setOperation(next)
  }

  function close() {
    if (!pending) setOperation(null)
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (!operation || pending) return

    if (operation === "edit") {
      const trimmedTitle = title.trim()
      if (!trimmedTitle || trimmedTitle.length > 120) {
        setError("Enter a title between 1 and 120 characters.")
        titleInputRef.current?.focus()
        return
      }
      const trimmedWeightage = weightage.trim()
      const parsedWeightage = Number(trimmedWeightage)
      if (
        !trimmedWeightage ||
        !Number.isFinite(parsedWeightage) ||
        parsedWeightage < 0 ||
        parsedWeightage > 100
      ) {
        setError("Enter a weightage between 0 and 100.")
        weightageInputRef.current?.focus()
        return
      }

      setError("")
      startTransition(async () => {
        try {
          const result = await updateSubjectAction({
            workspaceSlug,
            examId,
            subjectId: subject.id,
            title: trimmedTitle,
            summary: summary.trim() || null,
            weightage: parsedWeightage,
            ...(subject.revision !== undefined
              ? { expectedRevision: subject.revision }
              : {}),
            idempotencyKey: createIdempotencyKey(),
          })
          if (!result.ok) {
            setError(result.error)
            return
          }
          setOperation(null)
          toast.success("Subject updated")
        } catch {
          setError("The change could not be saved. Please try again.")
        }
      })
      return
    }

    const requested = operation
    setError("")
    startTransition(async () => {
      try {
        const result =
          requested === "detach"
            ? await detachSubjectAction({
                workspaceSlug,
                examId,
                subjectId: subject.id,
                idempotencyKey: createIdempotencyKey(),
              })
            : await deleteSubjectAction({
                workspaceSlug,
                examId,
                subjectId: subject.id,
                ...(subject.revision !== undefined
                  ? { expectedRevision: subject.revision }
                  : {}),
                idempotencyKey: createIdempotencyKey(),
              })
        if (!result.ok) {
          setError(result.error)
          return
        }
        setOperation(null)
        toast.success(
          requested === "detach"
            ? "Subject removed from exam"
            : "Subject deleted"
        )
        onRemovedOrDeleted?.()
      } catch {
        setError("The request could not be completed. Please try again.")
      }
    })
  }

  const menuContent = (
    <DropdownMenuContent align="end">
      <DropdownMenuGroup>
        <DropdownMenuItem
          className="min-h-11"
          onClick={() => open("edit")}
        >
          <PencilIcon aria-hidden="true" /> Edit subject
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11"
          onClick={() => open("detach")}
        >
          <UnlinkIcon aria-hidden="true" /> Remove from exam
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11"
          variant="destructive"
          onClick={() => open("delete")}
        >
          <Trash2Icon aria-hidden="true" /> Delete subject
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  )

  return (
    <>
      {variant === "header" ? (
        <div
          data-subject-header-actions
          onPointerDown={(event) => event.stopPropagation()}
        >
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Actions for ${subject.name}`}
              className={cn(
                buttonVariants({ variant: "outline", size: "icon" }),
                "size-11 sm:size-9"
              )}
            >
              <EllipsisVerticalIcon aria-hidden="true" />
            </DropdownMenuTrigger>
            {menuContent}
          </DropdownMenu>
        </div>
      ) : (
        <>
          <div
            className="absolute top-2 right-2 z-20 md:hidden"
            data-subject-mobile-actions
            onPointerDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`Actions for ${subject.name}`}
                className={cn(
                  buttonVariants({ variant: "ghost", size: "icon" }),
                  "size-11"
                )}
              >
                <EllipsisVerticalIcon aria-hidden="true" />
              </DropdownMenuTrigger>
              {menuContent}
            </DropdownMenu>
          </div>

          <TooltipProvider delay={250}>
            <div
              data-subject-actions
              role="group"
              aria-label="Subject actions"
              onPointerDown={(event) => event.stopPropagation()}
              className="absolute top-2 right-2 z-20 hidden items-center rounded-full border border-border bg-card/40 p-0.5 opacity-100 shadow-xs backdrop-blur-xl transition-opacity motion-reduce:transition-none md:pointer-events-none md:flex md:opacity-0 md:group-focus-within/subject:pointer-events-auto md:group-focus-within/subject:opacity-100 md:group-hover/subject:pointer-events-auto md:group-hover/subject:opacity-100 [@media(not_(any-pointer:fine))]:pointer-events-auto [@media(not_(any-pointer:fine))]:opacity-100"
            >
              <Tooltip
                open={activeTip === "edit"}
                onOpenChange={(next) =>
                  setActiveTip((current) =>
                    next ? "edit" : current === "edit" ? null : current
                  )
                }
              >
                <TooltipTrigger
                  type="button"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "icon" }),
                    "size-11 md:size-9"
                  )}
                  aria-label={`Edit ${subject.name}`}
                  onMouseEnter={() => setActiveTip("edit")}
                  onClick={() => open("edit")}
                >
                  <PencilIcon aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent>Edit subject</TooltipContent>
              </Tooltip>

              <Tooltip
                open={activeTip === "detach"}
                onOpenChange={(next) =>
                  setActiveTip((current) =>
                    next ? "detach" : current === "detach" ? null : current
                  )
                }
              >
                <TooltipTrigger
                  type="button"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "icon" }),
                    "size-11 md:size-9"
                  )}
                  aria-label={`Remove ${subject.name} from exam`}
                  onMouseEnter={() => setActiveTip("detach")}
                  onClick={() => open("detach")}
                >
                  <UnlinkIcon aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent>Remove from exam</TooltipContent>
              </Tooltip>

              <Tooltip
                open={activeTip === "delete"}
                onOpenChange={(next) =>
                  setActiveTip((current) =>
                    next ? "delete" : current === "delete" ? null : current
                  )
                }
              >
                <TooltipTrigger
                  type="button"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "icon" }),
                    "size-11 text-destructive hover:text-destructive md:size-9"
                  )}
                  aria-label={`Delete ${subject.name}`}
                  onMouseEnter={() => setActiveTip("delete")}
                  onClick={() => open("delete")}
                >
                  <Trash2Icon aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent>Delete subject</TooltipContent>
              </Tooltip>
            </div>
          </TooltipProvider>
        </>
      )}

      <Dialog
        open={operation === "edit"}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        <DialogContent
          showCloseButton={!pending}
          className="max-w-[calc(100%-32px)] sm:max-w-md"
        >
          <form onSubmit={submit} className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>Edit subject</DialogTitle>
              <DialogDescription>
                Title and summary apply wherever this subject is shared.
                Weightage applies only to this exam.
              </DialogDescription>
            </DialogHeader>

            <FieldGroup>
              <Field data-invalid={!!error && !title.trim()}>
                <FieldLabel htmlFor={titleId}>Title</FieldLabel>
                <Input
                  ref={titleInputRef}
                  id={titleId}
                  name="title"
                  autoComplete="off"
                  autoFocus
                  required
                  maxLength={120}
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value)
                    setError("")
                  }}
                  disabled={pending}
                  aria-invalid={!!error && !title.trim()}
                  className="h-11"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor={summaryId}>Summary (optional)</FieldLabel>
                <Textarea
                  id={summaryId}
                  name="summary"
                  rows={3}
                  maxLength={4000}
                  value={summary}
                  onChange={(event) => {
                    setSummary(event.target.value)
                    setError("")
                  }}
                  disabled={pending}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor={weightageId}>Weightage (%)</FieldLabel>
                <Input
                  ref={weightageInputRef}
                  id={weightageId}
                  name="weightage"
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  inputMode="decimal"
                  required
                  value={weightage}
                  onChange={(event) => {
                    setWeightage(event.target.value)
                    setError("")
                  }}
                  disabled={pending}
                  className="h-11"
                />
                <FieldDescription>
                  Applies only to this exam (0–100%).
                </FieldDescription>
              </Field>

              {error ? <FieldError role="alert">{error}</FieldError> : null}
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={pending}
                onClick={close}
              >
                Cancel
              </Button>
              <Button type="submit" className="h-11" disabled={pending}>
                {pending ? (
                  <Loader2Icon className="animate-spin" aria-hidden="true" />
                ) : null}
                {pending ? "Saving..." : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={operation === "detach"}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        <AlertDialogContent className="max-w-[calc(100%-32px)] sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove subject from exam?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium break-words text-foreground">
                {subject.name}
              </span>{" "}
              will only be unlinked from this exam. Its syllabus stays
              available in your workspace for other exams or re-attaching later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              className="h-11"
              disabled={pending}
              onClick={close}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="h-11"
              disabled={pending}
              onClick={() => submit()}
            >
              {pending ? (
                <Loader2Icon className="animate-spin" aria-hidden="true" />
              ) : (
                <UnlinkIcon data-icon="inline-start" aria-hidden="true" />
              )}
              {pending ? "Removing..." : "Remove from exam"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={operation === "delete"}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        <AlertDialogContent className="max-w-[calc(100%-32px)] sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete subject?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium break-words text-foreground">
                {subject.name}
              </span>{" "}
              and its syllabus will be archived across this workspace,
              including any other exams sharing it. Completed test history stays
              preserved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              className="h-11"
              disabled={pending}
              onClick={close}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11"
              disabled={pending}
              onClick={() => submit()}
            >
              {pending ? (
                <Loader2Icon className="animate-spin" aria-hidden="true" />
              ) : (
                <Trash2Icon data-icon="inline-start" aria-hidden="true" />
              )}
              {pending ? "Deleting..." : "Delete subject"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
