import { Prisma, type PrismaClient } from "@/generated/prisma/client"
import type { ExecuteToolActionInput } from "./execute-tool-action"
import { ToolActionExecutionError } from "./errors"

type TransactionOptions = {
  isolationLevel?: Prisma.TransactionIsolationLevel
  maxWait?: number
  timeout?: number
}

function serializationFailure(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false
  if (error.code === "P2034") return true
  if (error.code !== "P2010") return false
  const adapterError = error.meta?.driverAdapterError as
    { cause?: { originalCode?: string } } | undefined
  return ["40001", "40P01"].includes(
    String(error.meta?.code ?? adapterError?.cause?.originalCode)
  )
}

/** Revalidate a dispatched action in the same transaction that uses its authority. */
export async function runActionTransaction<T>(
  client: Pick<PrismaClient, "$transaction">,
  input: ExecuteToolActionInput,
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: TransactionOptions
): Promise<T> {
  const authorize = input.authorizeTransaction
  if (!authorize) return client.$transaction(operation, options)

  for (let attempt = 0; ; attempt++) {
    try {
      return await client.$transaction(
        async (tx) => {
          await authorize(tx)
          return operation(tx)
        },
        { ...options, isolationLevel: "Serializable" }
      )
    } catch (error) {
      if (!serializationFailure(error)) throw error
      // The conflicting transaction rolled back. The next snapshot must
      // recheck policy before trying the original domain operation again.
      if (attempt === 2)
        throw new ToolActionExecutionError(
          "The action conflicted with a concurrent change. Retry using the same operation key.",
          "RUN_IN_PROGRESS"
        )
    }
  }
}
