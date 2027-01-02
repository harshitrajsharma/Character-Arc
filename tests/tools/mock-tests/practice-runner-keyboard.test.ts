// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, mock, test } from "bun:test"

mock.module("server-only", () => ({}))
mock.module("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {
    throw new Error("REDIRECT")
  },
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
}))

const { resolvePracticeEnterAction } = await import(
  "@/components/tools/mock-tests/practice-runner"
)

describe("resolvePracticeEnterAction", () => {
  test("triggers check on Enter from focused radio/checkbox/option inside [data-question-options] when selected", () => {
    for (const tagName of ["INPUT", "BUTTON"]) {
      expect(
        resolvePracticeEnterAction({
          target: { tagName, inCalculator: false, inOptions: true },
          hasActiveCheck: false,
          isChoice: true,
          selectedKeysCount: 1,
          answerText: "",
        })
      ).toEqual({ action: "check", preventDefault: true })
    }

    // Prevents accidental toggle/submit if focused option has no selected answer yet
    expect(
      resolvePracticeEnterAction({
        target: { tagName: "INPUT", inCalculator: false, inOptions: true },
        hasActiveCheck: false,
        isChoice: true,
        selectedKeysCount: 0,
        answerText: "",
      })
    ).toEqual({ action: "ignore", preventDefault: true })
  })

  test("advances to next question on Enter after check while option or numeric input stays focused", () => {
    expect(
      resolvePracticeEnterAction({
        target: { tagName: "INPUT", inCalculator: false, inOptions: true },
        hasActiveCheck: true,
        isChoice: true,
        selectedKeysCount: 1,
        answerText: "",
      })
    ).toEqual({ action: "next", preventDefault: true })

    expect(
      resolvePracticeEnterAction({
        target: {
          tagName: "INPUT",
          id: "practice-numeric-answer",
          inCalculator: false,
          inOptions: false,
        },
        hasActiveCheck: true,
        isChoice: false,
        selectedKeysCount: 0,
        answerText: "1025",
      })
    ).toEqual({ action: "next", preventDefault: true })

    expect(
      resolvePracticeEnterAction({
        target: {
          tagName: "INPUT",
          id: "practice-numeric-answer",
          inCalculator: false,
          inOptions: false,
        },
        hasActiveCheck: false,
        isChoice: false,
        selectedKeysCount: 0,
        answerText: "1025",
      })
    ).toEqual({ action: "check", preventDefault: true })
  })

  test("ignores Enter on unrelated inputs, textareas, buttons, links, and calculator controls", () => {
    const ignoredTargets = [
      { tagName: "INPUT", inCalculator: false, inOptions: false },
      { tagName: "TEXTAREA", inCalculator: false, inOptions: false },
      { tagName: "SELECT", inCalculator: false, inOptions: false },
      { tagName: "BUTTON", inCalculator: false, inOptions: false },
      { tagName: "A", inCalculator: false, inOptions: false },
      { tagName: "BUTTON", inCalculator: true, inOptions: false },
      {
        tagName: "DIV",
        isContentEditable: true,
        inCalculator: false,
        inOptions: false,
      },
    ]

    for (const target of ignoredTargets) {
      expect(
        resolvePracticeEnterAction({
          target,
          hasActiveCheck: false,
          isChoice: true,
          selectedKeysCount: 1,
          answerText: "42",
        })
      ).toEqual({ action: "ignore", preventDefault: false })

      expect(
        resolvePracticeEnterAction({
          target,
          hasActiveCheck: true,
          isChoice: true,
          selectedKeysCount: 1,
          answerText: "42",
        })
      ).toEqual({ action: "ignore", preventDefault: false })
    }
  })
})
