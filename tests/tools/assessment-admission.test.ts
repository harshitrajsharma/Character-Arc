// @ts-expect-error Bun supplies this module at test runtime.
import { expect, test } from "bun:test"
import { createAssessmentAdmission } from "@/lib/tools/mock-tests/attempt-admission"

test("bounds queued work and admits the next request when a slot is free", async () => {
  const admit = createAssessmentAdmission(1, 1, 5_000)
  const release = Promise.withResolvers<void>()
  const first = admit(() => release.promise)
  const executed: string[] = []
  const second = admit(async () => {
    executed.push("second")
  })

  await expect(
    admit(async () => {
      executed.push("overflow")
    })
  ).rejects.toMatchObject({ code: "RUN_IN_PROGRESS" })
  expect(executed).toEqual([])
  release.resolve()
  await Promise.all([first, second])
  expect(executed).toEqual(["second"])
})

test("expiring a waiting request never runs it or leaks an admission slot", async () => {
  const admit = createAssessmentAdmission(1, 1, 10)
  const release = Promise.withResolvers<void>()
  const first = admit(() => release.promise)
  let executed = false
  await expect(
    admit(async () => {
      executed = true
    })
  ).rejects.toMatchObject({ code: "RUN_IN_PROGRESS" })
  release.resolve()
  await first
  expect(executed).toBe(false)
  await expect(admit(async () => "available")).resolves.toBe("available")
})
