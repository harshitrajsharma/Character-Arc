// @ts-expect-error Bun supplies this module at test runtime.
import { expect, test } from "bun:test"
import { readRuntimeBudget } from "@/lib/config/runtime-budget"
import { canInvokeAssessmentWorker } from "@/lib/tools/mock-tests/worker-auth"

const workerSecret = "Example-32-characters-for-unit-testing"

test("worker authentication fails closed and accepts only its dedicated bearer", () => {
  const correct = `Bearer ${workerSecret}`
  expect(canInvokeAssessmentWorker(correct, workerSecret)).toBe(true)
  expect(canInvokeAssessmentWorker(correct, undefined)).toBe(false)
  expect(canInvokeAssessmentWorker(null, workerSecret)).toBe(false)
  expect(canInvokeAssessmentWorker(`Basic ${workerSecret}`, workerSecret)).toBe(false)
  expect(canInvokeAssessmentWorker(`Bearer ${workerSecret}-extra`, workerSecret)).toBe(false)
  expect(canInvokeAssessmentWorker("Bearer short", "short")).toBe(false)
})

test("Vercel uses a smaller pool and rejects invalid process budgets", () => {
  expect(readRuntimeBudget({ VERCEL: "1" })).toMatchObject({
    poolMax: 4,
    assessmentConcurrency: 3,
    gradingConcurrency: 2,
  })
  expect(readRuntimeBudget({})).toMatchObject({ poolMax: 20, assessmentConcurrency: 12 })
  expect(() => readRuntimeBudget({ DATABASE_POOL_MAX: "invalid" })).toThrow("DATABASE_POOL_MAX")
  expect(() => readRuntimeBudget({ DATABASE_POOL_MAX: "3", ASSESSMENT_REQUEST_CONCURRENCY: "3" })).toThrow("ASSESSMENT_REQUEST_CONCURRENCY")
})
