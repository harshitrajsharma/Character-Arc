import Image from "next/image"
import { cn } from "@/lib/utils"

type CharacterArcLogoProps = {
  className?: string
}

export function CharacterArcLogo({ className }: CharacterArcLogoProps) {
  return (
    <Image
      src="/ch-arc-horizontal-transparent-svg-fiill-logo.svg"
      alt="Character Arc"
      width={250}
      height={100}
      priority
      unoptimized
      className={cn(
        "h-6 w-auto shrink-0 brightness-0 dark:brightness-80",
        className
      )}
    />
  )
}

export function CharacterArcMark({ className }: CharacterArcLogoProps) {
  return (
    <Image
      src="/icon.svg"
      alt=""
      width={32}
      height={32}
      className={cn("size-8 shrink-0", className)}
    />
  )
}
