import { MarkdownContent } from "@/components/editor/markdown-content"
import { RichContent } from "./rich-content"

const editorHtml =
  /^\s*<(?:p|div|h[1-6]|ul|ol|pre|blockquote|table|figure|img|hr)(?:[\s/>])/i
const plainEditorParagraphs = /^(?:<p>(?:[^<]|<br\s*\/?>)*<\/p>\s*)+$/i
const markdownBlock =
  /^(?:#{1,6}[ \t]+|[ \t]*[-*+][ \t]+|[ \t]*\d+[.)][ \t]+|```)/m
const editorEntities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  nbsp: " ",
  quot: '"',
  "#39": "'",
}

export function AssessmentInstructionContent({
  content,
  className,
}: {
  content: string
  className?: string
}) {
  // The rich editor stores HTML. Imported instructions also arrive as plain Markdown.
  if (!editorHtml.test(content)) {
    return <MarkdownContent markdown={content} className={className} />
  }

  // A plain-text paste can wrap literal Markdown in editor paragraphs and line breaks.
  const trimmed = content.trim()
  if (plainEditorParagraphs.test(trimmed)) {
    const markdown = trimmed
      .replace(/<p>/gi, "")
      .replace(/<\/p>\s*/gi, "\n\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(
        /&(amp|lt|gt|nbsp|quot|#39);/g,
        (entity, name: string) => editorEntities[name] ?? entity
      )
    if (markdownBlock.test(markdown)) {
      return <MarkdownContent markdown={markdown} className={className} />
    }
  }

  return <RichContent html={content} className={className} />
}
