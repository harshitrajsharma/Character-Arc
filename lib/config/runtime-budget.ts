function integerSetting(
  name: string,
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
) {
  if (value === undefined) return fallback
  const parsed = Number(value)
  if (!/^\d+$/.test(value) || !Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}.`)
  }
  return parsed
}

export function readRuntimeBudget(environment: Record<string, string | undefined>) {
  const vercel = environment.VERCEL === "1"
  const poolMax = integerSetting("DATABASE_POOL_MAX", environment.DATABASE_POOL_MAX, vercel ? 4 : 20, 2, 30)
  return {
    poolMax,
    poolIdleMillis: vercel ? 5_000 : 30_000,
    poolConnectMillis: vercel ? 5_000 : 30_000,
    assessmentConcurrency: integerSetting(
      "ASSESSMENT_REQUEST_CONCURRENCY",
      environment.ASSESSMENT_REQUEST_CONCURRENCY,
      Math.min(12, poolMax - 1),
      1,
      poolMax - 1
    ),
    gradingConcurrency: integerSetting(
      "ASSESSMENT_GRADING_CONCURRENCY",
      environment.ASSESSMENT_GRADING_CONCURRENCY,
      2,
      1,
      Math.min(8, poolMax)
    ),
  }
}
