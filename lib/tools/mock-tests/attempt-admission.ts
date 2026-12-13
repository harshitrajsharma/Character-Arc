import { readRuntimeBudget } from "@/lib/config/runtime-budget"
import { ToolActionExecutionError } from "@/lib/tools/errors"

export function createAssessmentAdmission(
  concurrency: number,
  maxPending: number,
  waitMs: number
) {
  const pending: Array<() => void> = []
  let running = 0

  function busy() {
    return new ToolActionExecutionError(
      "The assessment server is busy. Retry the same request shortly.",
      "RUN_IN_PROGRESS"
    )
  }

  return async function withAdmission<T>(
    operation: () => Promise<T>
  ): Promise<T> {
    if (running < concurrency) {
      running++
    } else {
      if (pending.length >= maxPending) throw busy()
      await new Promise<void>((resolve, reject) => {
        const admit = () => {
          clearTimeout(timer)
          resolve()
        }
        const timer = setTimeout(() => {
          const index = pending.indexOf(admit)
          if (index !== -1) pending.splice(index, 1)
          reject(busy())
        }, waitMs)
        pending.push(admit)
      })
    }

    try {
      return await operation()
    } finally {
      const next = pending.shift()
      if (next) next()
      else running--
    }
  }
}

// Leave capacity in the process pool for other requests. This
// limits work admitted to one process. PostgreSQL still decides every mutation.
export const withAssessmentAdmission = createAssessmentAdmission(
  readRuntimeBudget(process.env).assessmentConcurrency,
  1_000,
  25_000
)
