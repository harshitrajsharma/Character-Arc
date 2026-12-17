import { createInterface } from "node:readline/promises"
import { ReleaseDatabaseTargetError } from "@/lib/tools/release-database"
import {
  extractSupabaseProjectRef,
  normalizeOptionalPathInput,
  validateRemoteSyncTarget,
} from "./remote-registry-sync-helpers"

const SUPABASE_REF_PATTERN = /^[a-z0-9]{20}$/

export class InterruptedPromptError extends Error {
  constructor() {
    super("Aborted by user.")
  }
}

export type RemoteDatabasePromptContext = {
  url: string
  projectRef: string
  caFile?: string
  database: string
}

export function assertInteractiveTty(): boolean {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      "Interactive TTY terminal required: stdin and stdout must be TTYs so PostgreSQL credentials are read via masked input without shell history exposure."
    )
    process.exitCode = 1
    return false
  }
  return true
}

export async function readMaskedLine(promptText: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("Interactive TTY terminal is required for masked input.")
  }

  process.stdout.write(promptText)

  return new Promise<string>((resolve, reject) => {
    const chars: string[] = []
    let skippingEscape = false
    const wasRaw = Boolean(process.stdin.isRaw)

    const cleanup = () => {
      process.stdin.removeListener("data", onData)
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(wasRaw)
      }
      process.stdin.pause()
    }

    const onData = (chunk: string | Buffer) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8")
      for (const ch of text) {
        if (skippingEscape) {
          if (ch >= "@" && ch <= "~") {
            skippingEscape = false
          }
          continue
        }
        if (ch === "\u0003") {
          cleanup()
          process.stdout.write("\n")
          reject(new InterruptedPromptError())
          return
        }
        if (ch === "\r" || ch === "\n") {
          cleanup()
          process.stdout.write("\n")
          resolve(chars.join(""))
          return
        }
        if (ch === "\u001b") {
          skippingEscape = true
          continue
        }
        if (ch === "\u007f" || ch === "\b") {
          if (chars.length > 0) {
            chars.pop()
            process.stdout.write("\b \b")
          }
          continue
        }
        if (ch < " ") {
          continue
        }
        chars.push(ch)
        process.stdout.write("*")
      }
    }

    process.stdin.setRawMode(true)
    process.stdin.resume()
    process.stdin.on("data", onData)
  })
}

export async function askPlainLine(promptText: string): Promise<string> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  try {
    return await rl.question(promptText)
  } finally {
    rl.close()
  }
}

export async function resolveDatabaseUrl(
  existingEnvUrl: string | undefined
): Promise<string> {
  if (existingEnvUrl && existingEnvUrl.trim().length > 0) {
    const answer = (
      await askPlainLine(
        "CHARACTER_ARC_RELEASE_DATABASE_URL is already set in this environment. Reuse it? [Y/n]: "
      )
    )
      .trim()
      .toLowerCase()
    if (answer === "" || answer === "y" || answer === "yes") {
      return existingEnvUrl.trim()
    }
    if (answer !== "n" && answer !== "no") {
      throw new Error(
        "Please answer Y or n when choosing whether to reuse the environment URL."
      )
    }
  }

  const entered = (
    await readMaskedLine(
      "Enter remote Supabase PostgreSQL URL (port 5432 direct or session pooler, masked): "
    )
  ).trim()

  if (!entered) {
    throw new Error("No database URL entered. Aborted.")
  }
  return entered
}

export async function promptRemoteDatabaseContext(): Promise<RemoteDatabasePromptContext> {
  const originalEnvUrl = process.env.CHARACTER_ARC_RELEASE_DATABASE_URL
  const url = await resolveDatabaseUrl(originalEnvUrl)

  let projectRef = extractSupabaseProjectRef(url)
  if (projectRef) {
    console.log(`Detected Supabase project ref: ${projectRef}`)
  } else {
    console.log(
      "Could not infer the Supabase project ref automatically from URL host/username."
    )
    projectRef = (
      await askPlainLine(
        "Enter Supabase project ref (20 lowercase alphanumeric characters): "
      )
    ).trim()
    if (!SUPABASE_REF_PATTERN.test(projectRef)) {
      throw new ReleaseDatabaseTargetError(
        "Invalid Supabase project ref. Expected 20 lowercase alphanumeric characters."
      )
    }
  }

  const caRaw = await askPlainLine(
    "Optional Supabase CA certificate path (Enter to skip / use OS trust store): "
  )
  const caFile = normalizeOptionalPathInput(caRaw)

  const validated = validateRemoteSyncTarget({ url, projectRef, caFile })
  return {
    url,
    projectRef,
    caFile,
    database: validated.database,
  }
}

export async function runWithReleaseDatabaseUrl<T>(
  url: string,
  task: () => Promise<T>
): Promise<T> {
  const hadOriginalEnvUrl = Object.prototype.hasOwnProperty.call(
    process.env,
    "CHARACTER_ARC_RELEASE_DATABASE_URL"
  )
  const originalEnvUrl = process.env.CHARACTER_ARC_RELEASE_DATABASE_URL

  process.env.CHARACTER_ARC_RELEASE_DATABASE_URL = url
  try {
    return await task()
  } finally {
    if (hadOriginalEnvUrl) {
      process.env.CHARACTER_ARC_RELEASE_DATABASE_URL = originalEnvUrl
    } else {
      delete process.env.CHARACTER_ARC_RELEASE_DATABASE_URL
    }
  }
}

export function handleRemoteCliError(error: unknown, fallbackMessage: string) {
  if (error instanceof InterruptedPromptError) {
    console.error("Aborted by user.")
    process.exitCode = 130
    return
  }
  if (error instanceof ReleaseDatabaseTargetError) {
    console.error(`Target validation failed: ${error.message}`)
    process.exitCode = 1
    return
  }
  const message =
    error instanceof Error && error.message ? error.message : fallbackMessage
  console.error(message)
  process.exitCode = 1
}
