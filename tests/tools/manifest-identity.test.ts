// @ts-expect-error Bun supplies this module at test runtime.
import { expect, test } from "bun:test"
import { mockTestsManifest } from "@/lib/tools/definitions/mock-tests/manifest"
import { matchesTrustedManifest } from "@/lib/tools/manifest-identity"

test("a repeated manifest is reusable and a later permission drift is rejected", () => {
  const stored = structuredClone(mockTestsManifest)
  expect(matchesTrustedManifest(stored, mockTestsManifest)).toBe(true)
  expect(matchesTrustedManifest(structuredClone(stored), mockTestsManifest)).toBe(true)
  stored.actions[0].requiredPermissions = []
  expect(matchesTrustedManifest(stored, mockTestsManifest)).toBe(false)
  expect(matchesTrustedManifest(structuredClone(mockTestsManifest), mockTestsManifest)).toBe(true)
})
