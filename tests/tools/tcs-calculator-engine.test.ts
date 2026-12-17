// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { readFileSync } from "node:fs"
import path from "node:path"

import {
  applyCalculatorAction,
  createCalculatorState,
  type CalculatorAction,
  type CalculatorState,
} from "@/lib/tools/mock-tests/tcs-calculator-engine"
import { VirtualCalculator } from "@/components/tools/mock-tests/virtual-calculator"

function runActions(
  actions: CalculatorAction[],
  initial: CalculatorState = createCalculatorState("Deg")
): CalculatorState {
  let state = initial
  for (const action of actions) {
    state = applyCalculatorAction(state, action)
  }
  return state
}

function enterDigits(str: string): CalculatorAction[] {
  const actions: CalculatorAction[] = []
  for (const ch of str) {
    if (ch === ".") actions.push({ type: "decimal" })
    else if (ch === "-") actions.push({ type: "toggleSign" })
    else actions.push({ type: "digit", digit: ch })
  }
  return actions
}

describe("TCS iON scientific calculator math engine", () => {
  test("never uses eval or new Function and avoids global keydown capture in UI", () => {
    const engineSource = readFileSync(
      path.resolve(process.cwd(), "lib/tools/mock-tests/tcs-calculator-engine.ts"),
      "utf8"
    )
    expect(engineSource).not.toMatch(/\beval\s*\(/)
    expect(engineSource).not.toMatch(/\bnew\s+Function\b/)

    const uiSource = readFileSync(
      path.resolve(process.cwd(), "components/tools/mock-tests/virtual-calculator.tsx"),
      "utf8"
    )
    expect(uiSource).not.toContain('addEventListener("keydown"')
  })

  test("evaluates postfix trigonometry cleanly in Deg and Rad modes", () => {
    // Deg mode default
    const sin30 = runActions([...enterDigits("30"), { type: "unary", op: "sin" }])
    expect(sin30.display).toBe("0.5")
    expect(sin30.expression).toBe("sin(30)")

    expect(
      runActions([...enterDigits("60"), { type: "unary", op: "cos" }]).display
    ).toBe("0.5")
    expect(
      runActions([...enterDigits("90"), { type: "unary", op: "cos" }]).display
    ).toBe("0")
    expect(
      runActions([...enterDigits("180"), { type: "unary", op: "sin" }]).display
    ).toBe("0")
    expect(
      runActions([...enterDigits("45"), { type: "unary", op: "tan" }]).display
    ).toBe("1")
    expect(
      runActions([...enterDigits("90"), { type: "unary", op: "tan" }]).display
    ).toBe("Undefined")

    // Inverse trig in Deg
    expect(
      runActions([...enterDigits("0.5"), { type: "unary", op: "asin" }]).display
    ).toBe("30")
    expect(
      runActions([...enterDigits("0.5"), { type: "unary", op: "acos" }]).display
    ).toBe("60")
    expect(
      runActions([...enterDigits("1"), { type: "unary", op: "atan" }]).display
    ).toBe("45")

    // Rad mode exact π evaluations
    const radSinPi = runActions([
      { type: "angleMode", mode: "Rad" },
      { type: "constant", constant: "pi" },
      { type: "unary", op: "sin" },
    ])
    expect(radSinPi.display).toBe("0")
    expect(radSinPi.expression).toBe("sin(π)")

    const radCosHalfPi = runActions([
      { type: "angleMode", mode: "Rad" },
      { type: "constant", constant: "pi" },
      { type: "binary", op: "/" },
      { type: "digit", digit: "2" },
      { type: "equals" },
      { type: "unary", op: "cos" },
    ])
    expect(radCosHalfPi.display).toBe("0")

    const radAsin = runActions([
      { type: "angleMode", mode: "Rad" },
      { type: "digit", digit: "1" },
      { type: "unary", op: "asin" },
    ])
    expect(Number(radAsin.display)).toBeCloseTo(Math.PI / 2, 10)
  })

  test("evaluates hyperbolics and inverse hyperbolics with domain checks", () => {
    expect(
      runActions([{ type: "digit", digit: "0" }, { type: "unary", op: "sinh" }])
        .display
    ).toBe("0")
    expect(
      runActions([{ type: "digit", digit: "0" }, { type: "unary", op: "cosh" }])
        .display
    ).toBe("1")
    expect(
      runActions([{ type: "digit", digit: "0" }, { type: "unary", op: "tanh" }])
        .display
    ).toBe("0")
    expect(
      Number(
        runActions([
          { type: "digit", digit: "1" },
          { type: "unary", op: "sinh" },
          { type: "unary", op: "asinh" },
        ]).display
      )
    ).toBeCloseTo(1, 10)
    expect(
      runActions([{ type: "digit", digit: "1" }, { type: "unary", op: "acosh" }])
        .display
    ).toBe("0")
    expect(
      runActions([...enterDigits("0.5"), { type: "unary", op: "acosh" }])
        .display
    ).toBe("Invalid Input")
    expect(
      runActions([{ type: "digit", digit: "0" }, { type: "unary", op: "atanh" }])
        .display
    ).toBe("0")
    expect(
      runActions([{ type: "digit", digit: "1" }, { type: "unary", op: "atanh" }])
        .display
    ).toBe("Undefined")
    expect(
      runActions([{ type: "digit", digit: "2" }, { type: "unary", op: "atanh" }])
        .display
    ).toBe("Invalid Input")
  })

  test("evaluates logarithms, exponentials, powers, and arbitrary roots", () => {
    expect(
      runActions([{ type: "digit", digit: "8" }, { type: "unary", op: "log2" }])
        .display
    ).toBe("3")
    expect(
      runActions([
        { type: "constant", constant: "e" },
        { type: "unary", op: "ln" },
      ]).display
    ).toBe("1")
    expect(
      runActions([...enterDigits("1000"), { type: "unary", op: "log" }]).display
    ).toBe("3")

    // Custom base log: 8 -> log_y(x) -> 2 -> = gives 3 (ln(8)/ln(2))
    expect(
      runActions([
        { type: "digit", digit: "8" },
        { type: "binary", op: "logbase" },
        { type: "digit", digit: "2" },
        { type: "equals" },
      ]).display
    ).toBe("3")

    // e^x and 10^x
    expect(
      Number(
        runActions([{ type: "digit", digit: "1" }, { type: "unary", op: "exp" }])
          .display
      )
    ).toBeCloseTo(Math.E, 10)
    expect(
      runActions([{ type: "digit", digit: "3" }, { type: "unary", op: "10x" }])
        .display
    ).toBe("1000")

    // x^y: 2 -> x^y -> 10 -> = gives 1024
    expect(
      runActions([
        { type: "digit", digit: "2" },
        { type: "binary", op: "^" },
        ...enterDigits("10"),
        { type: "equals" },
      ]).display
    ).toBe("1024")

    // y√x: 16 -> y√x -> 4 -> = gives 2; (-8) -> y√x -> 3 -> = gives -2
    expect(
      runActions([
        ...enterDigits("16"),
        { type: "binary", op: "yroot" },
        { type: "digit", digit: "4" },
        { type: "equals" },
      ]).display
    ).toBe("2")
    expect(
      runActions([
        { type: "digit", digit: "8" },
        { type: "toggleSign" },
        { type: "binary", op: "yroot" },
        { type: "digit", digit: "3" },
        { type: "equals" },
      ]).display
    ).toBe("-2")
    expect(
      runActions([
        { type: "digit", digit: "4" },
        { type: "toggleSign" },
        { type: "binary", op: "yroot" },
        { type: "digit", digit: "2" },
        { type: "equals" },
      ]).display
    ).toBe("Invalid Input")
  })

  test("evaluates x², x³, √, ∛, n!, 1/x, |x|, Exp, mod, and %", () => {
    expect(
      runActions([{ type: "digit", digit: "4" }, { type: "unary", op: "sqr" }])
        .display
    ).toBe("16")
    expect(
      runActions([{ type: "digit", digit: "3" }, { type: "unary", op: "cube" }])
        .display
    ).toBe("27")
    expect(
      runActions([...enterDigits("25"), { type: "unary", op: "sqrt" }]).display
    ).toBe("5")
    expect(
      runActions([
        ...enterDigits("27"),
        { type: "toggleSign" },
        { type: "unary", op: "cbrt" },
      ]).display
    ).toBe("-3")

    // Factorials: 0! = 1, 5! = 120, negative / decimal / >170 error
    expect(
      runActions([{ type: "digit", digit: "0" }, { type: "unary", op: "fact" }])
        .display
    ).toBe("1")
    expect(
      runActions([{ type: "digit", digit: "5" }, { type: "unary", op: "fact" }])
        .display
    ).toBe("120")
    expect(
      runActions([
        { type: "digit", digit: "2" },
        { type: "toggleSign" },
        { type: "unary", op: "fact" },
      ]).display
    ).toBe("Invalid Input")
    expect(
      runActions([...enterDigits("2.5"), { type: "unary", op: "fact" }])
        .display
    ).toBe("Invalid Input")
    expect(
      runActions([...enterDigits("171"), { type: "unary", op: "fact" }])
        .display
    ).toBe("Invalid Input")

    // 1/x and |x|
    expect(
      runActions([{ type: "digit", digit: "4" }, { type: "unary", op: "inv" }])
        .display
    ).toBe("0.25")
    expect(
      runActions([{ type: "digit", digit: "0" }, { type: "unary", op: "inv" }])
        .display
    ).toBe("Infinity")
    expect(
      runActions([
        ...enterDigits("42"),
        { type: "toggleSign" },
        { type: "unary", op: "abs" },
      ]).display
    ).toBe("42")

    // Exp scientific notation (positive & negative exponents)
    expect(
      runActions([
        ...enterDigits("2.5"),
        { type: "exp" },
        { type: "digit", digit: "3" },
        { type: "equals" },
      ]).display
    ).toBe("2500")
    expect(
      runActions([
        { type: "digit", digit: "2" },
        { type: "exp" },
        { type: "toggleSign" },
        { type: "digit", digit: "3" },
        { type: "equals" },
      ]).display
    ).toBe("0.002")

    // Modulo
    expect(
      runActions([
        ...enterDigits("17"),
        { type: "binary", op: "mod" },
        { type: "digit", digit: "5" },
        { type: "equals" },
      ]).display
    ).toBe("2")
    expect(
      runActions([
        ...enterDigits("10"),
        { type: "binary", op: "mod" },
        { type: "digit", digit: "0" },
        { type: "equals" },
      ]).display
    ).toBe("Undefined")

    // Percentage
    expect(
      runActions([...enterDigits("50"), { type: "percent" }]).display
    ).toBe("0.5")
    expect(
      runActions([
        ...enterDigits("200"),
        { type: "binary", op: "+" },
        ...enterDigits("10"),
        { type: "percent" },
        { type: "equals" },
      ]).display
    ).toBe("220")
    expect(
      runActions([
        ...enterDigits("200"),
        { type: "binary", op: "*" },
        ...enterDigits("10"),
        { type: "percent" },
        { type: "equals" },
      ]).display
    ).toBe("20")
  })

  test("enforces operator precedence, nested parentheses, backspace, and expression trail", () => {
    // 2 + 3 * 4 = 14 (precedence over left-to-right)
    expect(
      runActions([
        { type: "digit", digit: "2" },
        { type: "binary", op: "+" },
        { type: "digit", digit: "3" },
        { type: "binary", op: "*" },
        { type: "digit", digit: "4" },
        { type: "equals" },
      ]).display
    ).toBe("14")

    // (2 + 3) * 4 = 20
    const parenExpr = runActions([
      { type: "lparen" },
      { type: "digit", digit: "2" },
      { type: "binary", op: "+" },
      { type: "digit", digit: "3" },
      { type: "rparen" },
      { type: "binary", op: "*" },
      { type: "digit", digit: "4" },
      { type: "equals" },
    ])
    expect(parenExpr.display).toBe("20")
    expect(parenExpr.expression).toBe("(2 + 3) * 4")

    // Nested parentheses ((2 + 3) * (4 + 1)) = 25
    expect(
      runActions([
        { type: "lparen" },
        { type: "lparen" },
        { type: "digit", digit: "2" },
        { type: "binary", op: "+" },
        { type: "digit", digit: "3" },
        { type: "rparen" },
        { type: "binary", op: "*" },
        { type: "lparen" },
        { type: "digit", digit: "4" },
        { type: "binary", op: "+" },
        { type: "digit", digit: "1" },
        { type: "rparen" },
        { type: "rparen" },
        { type: "equals" },
      ]).display
    ).toBe("25")

    // Chained expression with unary trail: 30 -> sin -> + 5 = -> 5.5
    const chained = runActions([
      ...enterDigits("30"),
      { type: "unary", op: "sin" },
      { type: "binary", op: "+" },
      { type: "digit", digit: "5" },
      { type: "equals" },
    ])
    expect(chained.display).toBe("5.5")
    expect(chained.expression).toBe("sin(30) + 5")

    // Backspace during digit entry
    expect(
      runActions([
        { type: "digit", digit: "1" },
        { type: "digit", digit: "2" },
        { type: "digit", digit: "3" },
        { type: "backspace" },
      ]).display
    ).toBe("12")
  })

  test("handles MC/MR/MS/M+/M- memory operations and clean error recovery", () => {
    const memState = runActions([
      ...enterDigits("15"),
      { type: "memory", action: "MS" },
      { type: "clear" },
      { type: "digit", digit: "5" },
      { type: "memory", action: "M+" },
      { type: "digit", digit: "2" },
      { type: "memory", action: "M-" },
      { type: "clear" },
      { type: "memory", action: "MR" },
    ])
    expect(memState.memory).toBe(18)
    expect(memState.display).toBe("18")

    const clearedMem = applyCalculatorAction(memState, {
      type: "memory",
      action: "MC",
    })
    expect(clearedMem.memory).toBe(0)

    // Domain errors preserve memory and recover cleanly on digit or C
    const afterLnZero = runActions(
      [{ type: "digit", digit: "0" }, { type: "unary", op: "ln" }],
      memState
    )
    expect(afterLnZero.display).toBe("Invalid Input")
    expect(afterLnZero.error).toBe("Invalid Input")
    expect(afterLnZero.memory).toBe(18)

    const recoveredDigit = applyCalculatorAction(afterLnZero, {
      type: "digit",
      digit: "7",
    })
    expect(recoveredDigit.error).toBeNull()
    expect(recoveredDigit.display).toBe("7")
    expect(recoveredDigit.memory).toBe(18)

    const sqrtNeg = runActions([
      { type: "digit", digit: "9" },
      { type: "toggleSign" },
      { type: "unary", op: "sqrt" },
    ])
    expect(sqrtNeg.display).toBe("Invalid Input")
    const clearedErr = applyCalculatorAction(sqrtNeg, { type: "clear" })
    expect(clearedErr.error).toBeNull()
    expect(clearedErr.display).toBe("0")

    // asin(>1) & div by zero
    expect(
      runActions([{ type: "digit", digit: "2" }, { type: "unary", op: "asin" }])
        .display
    ).toBe("Invalid Input")
    expect(
      runActions([
        { type: "digit", digit: "5" },
        { type: "binary", op: "/" },
        { type: "digit", digit: "0" },
        { type: "equals" },
      ]).display
    ).toBe("Infinity")
  })
})

describe("VirtualCalculator TCS iON UI contract", () => {
  test("renders header controls, Deg default, memory row, and full 11x5 keypad", () => {
    const html = renderToStaticMarkup(
      React.createElement(VirtualCalculator, {
        isOpen: true,
        onClose: () => {},
      })
    )

    expect(html).toContain("Scientific Calculator")
    expect(html).toContain(">Help<")
    expect(html).toContain('aria-label="Minimize Calculator"')
    expect(html).toContain('aria-label="Close Calculator"')
    expect(html).toContain("data-calc-expression")
    expect(html).toContain("data-calc-display")
    expect(html).toContain("grid-cols-11")
    const inputs = html.match(/<input[^>]*>/g) ?? []
    const degInput = inputs.find((tag) => tag.includes('value="Deg"'))
    const radInput = inputs.find((tag) => tag.includes('value="Rad"'))
    expect(degInput).toContain("checked")
    expect(radInput).toBeDefined()
    expect(radInput).not.toContain("checked")

    for (const token of [
      "mod",
      "MC",
      "MR",
      "MS",
      "M+",
      "M-",
      "sinh",
      "cosh",
      "tanh",
      "Exp",
      "sinh⁻¹",
      "cosh⁻¹",
      "tanh⁻¹",
      "log₂x",
      "ln",
      "log",
      "logᵧx",
      "eˣ",
      "10ˣ",
      "xʸ",
      "x³",
      "x²",
      "sin⁻¹",
      "cos⁻¹",
      "tan⁻¹",
      "ʸ√x",
      "∛",
      "|x|",
      "1/x",
      "n!",
      "+/-",
    ]) {
      expect(html).toContain(token)
    }
  })
})
