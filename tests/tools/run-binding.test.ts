// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import { assertToolRunBinding } from "@/lib/tools/run-binding"

describe("tool reservation idempotency binding", () => {
  const existing = {
    actorId: "owner",
    actionKey: "exam.create",
    handlerVersion: "1",
    inputHash: "original-input",
  }

  test("accepts an exact replay", () => {
    expect(() => assertToolRunBinding(existing, { ...existing })).not.toThrow()
  })

  test("refuses changes to the actor, action, version or arguments", () => {
    for (const key of Object.keys(existing) as (keyof typeof existing)[]) {
      const changed = { ...existing, [key]: "different" }
      expect(() => assertToolRunBinding(existing, changed)).toThrow(
        "This idempotency key was already used for a different action or input."
      )
    }
  })
})
