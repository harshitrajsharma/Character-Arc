import type { ReactNode } from "react"

export function ExamRoomHeader({
  title,
  status,
  tools,
}: {
  title: string
  status?: ReactNode
  tools?: ReactNode
}) {
  return (
    <header className="flex min-h-8 shrink-0 items-center justify-between gap-3 bg-(--cbt-toolbar) px-3 text-slate-50">
      <div className="flex min-w-0 items-center gap-3">
        <h1
          title={title}
          className="min-w-0 truncate text-sm font-bold text-(--cbt-toolbar-title)"
        >
          {title}
        </h1>
        {status}
      </div>
      {tools && (
        <div
          role="group"
          aria-label="Assessment tools"
          className="flex shrink-0 items-center gap-1"
        >
          {tools}
        </div>
      )}
    </header>
  )
}
