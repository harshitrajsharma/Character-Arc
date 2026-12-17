/**
 * Pure, eval-free TCS iON GATE Scientific Calculator engine.
 * Supports Deg/Rad modes, postfix unary evaluation, operator precedence
 * Shunting-Yard evaluation with nested parentheses, scientific notation (Exp),
 * percentage (%), custom-base logs (log_y x), arbitrary roots (y-root x), and memory.
 */

export type CalculatorAngleMode = "Deg" | "Rad"

export type CalculatorBinaryOp =
  | "+"
  | "-"
  | "*"
  | "/"
  | "mod"
  | "^"
  | "yroot"
  | "logbase"

export type CalculatorUnaryOp =
  | "sin"
  | "cos"
  | "tan"
  | "asin"
  | "acos"
  | "atan"
  | "sinh"
  | "cosh"
  | "tanh"
  | "asinh"
  | "acosh"
  | "atanh"
  | "ln"
  | "log"
  | "log2"
  | "exp"
  | "10x"
  | "sqr"
  | "cube"
  | "sqrt"
  | "cbrt"
  | "inv"
  | "fact"
  | "abs"

export type CalculatorMemoryOp = "MC" | "MR" | "MS" | "M+" | "M-"

export type CalculatorToken =
  | { kind: "number"; value: number; label: string }
  | { kind: "op"; op: CalculatorBinaryOp }
  | { kind: "lparen" }
  | { kind: "rparen" }

export type CalculatorEntry = {
  text: string
  label?: string
  isFreshResult: boolean
  isPostEquals: boolean
}

export type CalculatorState = {
  angleMode: CalculatorAngleMode
  memory: number
  display: string
  expression: string
  tokens: CalculatorToken[]
  currentEntry: CalculatorEntry | null
  error: string | null
}

export type CalculatorAction =
  | { type: "digit"; digit: string }
  | { type: "decimal" }
  | { type: "exp" }
  | { type: "toggleSign" }
  | { type: "backspace" }
  | { type: "clear" }
  | { type: "binary"; op: CalculatorBinaryOp }
  | { type: "unary"; op: CalculatorUnaryOp }
  | { type: "percent" }
  | { type: "constant"; constant: "pi" | "e" }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "equals" }
  | { type: "angleMode"; mode: CalculatorAngleMode }
  | { type: "memory"; action: CalculatorMemoryOp }

const FACTORIAL_MAX_N = 170
const TRIG_ZERO_EPSILON = 1e-11

const OP_PRECEDENCE: Record<CalculatorBinaryOp, number> = {
  "+": 1,
  "-": 1,
  "*": 2,
  "/": 2,
  mod: 2,
  "^": 3,
  yroot: 3,
  logbase: 3,
}

const OP_RIGHT_ASSOC = new Set<CalculatorBinaryOp>(["^"])

const OP_DISPLAY: Record<CalculatorBinaryOp, string> = {
  "+": "+",
  "-": "-",
  "*": "*",
  "/": "/",
  mod: "mod",
  "^": "^",
  yroot: "yroot",
  logbase: "logbase",
}

const UNARY_DISPLAY: Record<CalculatorUnaryOp, (inner: string) => string> = {
  sin: (x) => `sin(${x})`,
  cos: (x) => `cos(${x})`,
  tan: (x) => `tan(${x})`,
  asin: (x) => `sin⁻¹(${x})`,
  acos: (x) => `cos⁻¹(${x})`,
  atan: (x) => `tan⁻¹(${x})`,
  sinh: (x) => `sinh(${x})`,
  cosh: (x) => `cosh(${x})`,
  tanh: (x) => `tanh(${x})`,
  asinh: (x) => `sinh⁻¹(${x})`,
  acosh: (x) => `cosh⁻¹(${x})`,
  atanh: (x) => `tanh⁻¹(${x})`,
  ln: (x) => `ln(${x})`,
  log: (x) => `log(${x})`,
  log2: (x) => `log₂(${x})`,
  exp: (x) => `e^(${x})`,
  "10x": (x) => `10^(${x})`,
  sqr: (x) => `sqr(${x})`,
  cube: (x) => `cube(${x})`,
  sqrt: (x) => `√(${x})`,
  cbrt: (x) => `∛(${x})`,
  inv: (x) => `1/(${x})`,
  fact: (x) => `fact(${x})`,
  abs: (x) => `|${x}|`,
}

export function createCalculatorState(
  angleMode: CalculatorAngleMode = "Deg"
): CalculatorState {
  return {
    angleMode,
    memory: 0,
    display: "0",
    expression: "",
    tokens: [],
    currentEntry: null,
    error: null,
  }
}

export function formatCalculatorNumber(value: number): string {
  if (!Number.isFinite(value)) return "Infinity"
  if (Object.is(value, -0) || value === 0) return "0"
  const rounded = Number(value.toPrecision(14))
  if (Object.is(rounded, -0) || rounded === 0) return "0"
  return String(rounded)
}

function cleanTrigResidual(value: number): number {
  if (!Number.isFinite(value)) return value
  if (Math.abs(value) < TRIG_ZERO_EPSILON) return 0
  return value
}

function parseEntryNumber(entryText: string): number {
  if (entryText.endsWith("e+") || entryText.endsWith("e-")) {
    return Number(`${entryText}0`)
  }
  return Number(entryText)
}

function normalizeCommittedEntry(entry: CalculatorEntry): {
  value: number
  label: string
} {
  const value = parseEntryNumber(entry.text)
  const cleanText = formatCalculatorNumber(value)
  return {
    value: Number.isFinite(value) ? value : 0,
    label: entry.label ?? cleanText,
  }
}

function renderTokensExpression(
  tokens: CalculatorToken[],
  currentEntry: CalculatorEntry | null
): string {
  const parts: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!
    if (token.kind === "lparen") {
      parts.push("(")
    } else if (token.kind === "rparen") {
      parts.push(")")
    } else if (token.kind === "number") {
      parts.push(token.label)
    } else {
      parts.push(` ${OP_DISPLAY[token.op]} `)
    }
  }
  if (currentEntry?.label) {
    parts.push(currentEntry.label)
  } else if (currentEntry?.isPostEquals) {
    // Result already placed expression in state.expression
  }
  return parts.join("").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim()
}

function withError(
  state: CalculatorState,
  message: "Invalid Input" | "Infinity" | "Undefined"
): CalculatorState {
  return {
    ...state,
    display: message,
    tokens: [],
    currentEntry: null,
    error: message,
  }
}

function applyBinaryMath(
  left: number,
  right: number,
  op: CalculatorBinaryOp
): { ok: true; value: number } | { ok: false; error: "Invalid Input" | "Infinity" | "Undefined" } {
  switch (op) {
    case "+":
      return checkFinite(left + right)
    case "-":
      return checkFinite(left - right)
    case "*":
      return checkFinite(left * right)
    case "/":
      if (right === 0) {
        return { ok: false, error: left === 0 ? "Undefined" : "Infinity" }
      }
      return checkFinite(left / right)
    case "mod":
      if (right === 0) return { ok: false, error: "Undefined" }
      return checkFinite(left % right)
    case "^": {
      const value = Math.pow(left, right)
      if (Number.isNaN(value)) return { ok: false, error: "Invalid Input" }
      return checkFinite(value)
    }
    case "yroot": {
      if (right === 0) return { ok: false, error: "Invalid Input" }
      if (left === 0 && right < 0) return { ok: false, error: "Infinity" }
      if (left < 0) {
        if (Number.isInteger(right) && Math.abs(right % 2) === 1) {
          return checkFinite(-Math.pow(-left, 1 / right))
        }
        return { ok: false, error: "Invalid Input" }
      }
      const value = Math.pow(left, 1 / right)
      if (Number.isNaN(value)) return { ok: false, error: "Invalid Input" }
      return checkFinite(value)
    }
    case "logbase": {
      if (left <= 0 || right <= 0 || right === 1) {
        return { ok: false, error: "Invalid Input" }
      }
      const value = Math.log(left) / Math.log(right)
      return checkFinite(value)
    }
  }
}

function checkFinite(
  value: number
): { ok: true; value: number } | { ok: false; error: "Invalid Input" | "Infinity" | "Undefined" } {
  if (Number.isNaN(value)) return { ok: false, error: "Invalid Input" }
  if (!Number.isFinite(value)) return { ok: false, error: "Infinity" }
  return { ok: true, value }
}

/**
 * Evaluates a balanced token stream via Shunting-Yard precedence parsing (zero eval).
 */
export function evaluateTokenExpression(
  tokens: CalculatorToken[]
): { ok: true; value: number } | { ok: false; error: "Invalid Input" | "Infinity" | "Undefined" } {
  if (tokens.length === 0) return { ok: true, value: 0 }

  const output: Array<{ kind: "number"; value: number } | { kind: "op"; op: CalculatorBinaryOp }> =
    []
  const ops: Array<{ kind: "op"; op: CalculatorBinaryOp } | { kind: "lparen" }> = []

  for (const token of tokens) {
    if (token.kind === "number") {
      output.push({ kind: "number", value: token.value })
    } else if (token.kind === "lparen") {
      ops.push({ kind: "lparen" })
    } else if (token.kind === "rparen") {
      let matched = false
      while (ops.length > 0) {
        const top = ops.pop()!
        if (top.kind === "lparen") {
          matched = true
          break
        }
        output.push(top)
      }
      if (!matched) return { ok: false, error: "Invalid Input" }
    } else {
      const prec = OP_PRECEDENCE[token.op]
      const rightAssoc = OP_RIGHT_ASSOC.has(token.op)
      while (ops.length > 0) {
        const top = ops[ops.length - 1]!
        if (top.kind !== "op") break
        const topPrec = OP_PRECEDENCE[top.op]
        if (topPrec > prec || (topPrec === prec && !rightAssoc)) {
          output.push(ops.pop() as { kind: "op"; op: CalculatorBinaryOp })
        } else {
          break
        }
      }
      ops.push({ kind: "op", op: token.op })
    }
  }

  while (ops.length > 0) {
    const top = ops.pop()!
    if (top.kind === "lparen") return { ok: false, error: "Invalid Input" }
    output.push(top)
  }

  const stack: number[] = []
  for (const item of output) {
    if (item.kind === "number") {
      stack.push(item.value)
    } else {
      const right = stack.pop()
      const left = stack.pop()
      if (left === undefined || right === undefined) {
        return { ok: false, error: "Invalid Input" }
      }
      const res = applyBinaryMath(left, right, item.op)
      if (!res.ok) return res
      stack.push(res.value)
    }
  }

  if (stack.length !== 1) return { ok: false, error: "Invalid Input" }
  return checkFinite(stack[0]!)
}

function factorialInteger(n: number): number {
  let result = 1
  for (let i = 2; i <= n; i++) result *= i
  return result
}

function applyUnaryMath(
  value: number,
  op: CalculatorUnaryOp,
  angleMode: CalculatorAngleMode
): { ok: true; value: number } | { ok: false; error: "Invalid Input" | "Infinity" | "Undefined" } {
  const toRad = (degOrRad: number) =>
    angleMode === "Deg" ? (degOrRad * Math.PI) / 180 : degOrRad
  const fromRad = (rad: number) =>
    angleMode === "Deg" ? (rad * 180) / Math.PI : rad

  switch (op) {
    case "sin": {
      if (angleMode === "Deg") {
        const mod = ((value % 360) + 360) % 360
        if (mod === 0 || mod === 180) return { ok: true, value: 0 }
        if (mod === 90) return { ok: true, value: 1 }
        if (mod === 270) return { ok: true, value: -1 }
      }
      return checkFinite(cleanTrigResidual(Math.sin(toRad(value))))
    }
    case "cos": {
      if (angleMode === "Deg") {
        const mod = ((value % 360) + 360) % 360
        if (mod === 0) return { ok: true, value: 1 }
        if (mod === 180) return { ok: true, value: -1 }
        if (mod === 90 || mod === 270) return { ok: true, value: 0 }
      }
      return checkFinite(cleanTrigResidual(Math.cos(toRad(value))))
    }
    case "tan": {
      if (angleMode === "Deg") {
        const mod = ((value % 360) + 360) % 360
        if (mod === 90 || mod === 270) return { ok: false, error: "Undefined" }
        if (mod === 0 || mod === 180) return { ok: true, value: 0 }
        if (mod === 45 || mod === 225) return { ok: true, value: 1 }
        if (mod === 135 || mod === 315) return { ok: true, value: -1 }
      } else {
        const radCos = Math.cos(value)
        if (Math.abs(radCos) < TRIG_ZERO_EPSILON) {
          return { ok: false, error: "Undefined" }
        }
      }
      return checkFinite(cleanTrigResidual(Math.tan(toRad(value))))
    }
    case "asin":
      if (value < -1 || value > 1) return { ok: false, error: "Invalid Input" }
      return checkFinite(cleanTrigResidual(fromRad(Math.asin(value))))
    case "acos":
      if (value < -1 || value > 1) return { ok: false, error: "Invalid Input" }
      return checkFinite(cleanTrigResidual(fromRad(Math.acos(value))))
    case "atan":
      return checkFinite(cleanTrigResidual(fromRad(Math.atan(value))))
    case "sinh":
      return checkFinite(Math.sinh(value))
    case "cosh":
      return checkFinite(Math.cosh(value))
    case "tanh":
      return checkFinite(Math.tanh(value))
    case "asinh":
      return checkFinite(Math.asinh(value))
    case "acosh":
      if (value < 1) return { ok: false, error: "Invalid Input" }
      return checkFinite(Math.acosh(value))
    case "atanh":
      if (value === 1 || value === -1) return { ok: false, error: "Undefined" }
      if (value < -1 || value > 1) return { ok: false, error: "Invalid Input" }
      return checkFinite(Math.atanh(value))
    case "ln":
      if (value <= 0) return { ok: false, error: "Invalid Input" }
      return checkFinite(Math.log(value))
    case "log":
      if (value <= 0) return { ok: false, error: "Invalid Input" }
      return checkFinite(Math.log10(value))
    case "log2":
      if (value <= 0) return { ok: false, error: "Invalid Input" }
      return checkFinite(Math.log2(value))
    case "exp":
      return checkFinite(Math.exp(value))
    case "10x":
      return checkFinite(Math.pow(10, value))
    case "sqr":
      return checkFinite(value * value)
    case "cube":
      return checkFinite(value * value * value)
    case "sqrt":
      if (value < 0) return { ok: false, error: "Invalid Input" }
      return checkFinite(Math.sqrt(value))
    case "cbrt":
      return checkFinite(Math.cbrt(value))
    case "inv":
      if (value === 0) return { ok: false, error: "Infinity" }
      return checkFinite(1 / value)
    case "fact":
      if (
        value < 0 ||
        !Number.isInteger(value) ||
        value > FACTORIAL_MAX_N
      ) {
        return { ok: false, error: "Invalid Input" }
      }
      return checkFinite(factorialInteger(value))
    case "abs":
      return checkFinite(Math.abs(value))
  }
}

function findMatchingOpenParen(tokens: CalculatorToken[]): number {
  let depth = 0
  for (let i = tokens.length - 1; i >= 0; i--) {
    const token = tokens[i]!
    if (token.kind === "rparen") depth++
    else if (token.kind === "lparen") {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function countOpenParens(tokens: CalculatorToken[]): number {
  let open = 0
  for (const token of tokens) {
    if (token.kind === "lparen") open++
    else if (token.kind === "rparen" && open > 0) open--
  }
  return open
}

function readCurrentNumericForAction(state: CalculatorState): {
  value: number
  label: string
} {
  if (state.currentEntry) {
    return normalizeCommittedEntry(state.currentEntry)
  }
  const parsedDisplay = Number(state.display)
  return {
    value: Number.isFinite(parsedDisplay) ? parsedDisplay : 0,
    label: formatCalculatorNumber(Number.isFinite(parsedDisplay) ? parsedDisplay : 0),
  }
}

export function applyCalculatorAction(
  prev: CalculatorState,
  action: CalculatorAction
): CalculatorState {
  if (action.type === "clear") {
    return {
      ...createCalculatorState(prev.angleMode),
      memory: prev.memory,
    }
  }

  if (action.type === "angleMode") {
    return { ...prev, angleMode: action.mode }
  }

  if (action.type === "memory") {
    switch (action.action) {
      case "MC":
        return { ...prev, memory: 0 }
      case "MR": {
        const clean = formatCalculatorNumber(prev.memory)
        return {
          ...prev,
          error: null,
          display: clean,
          expression: prev.currentEntry?.isPostEquals
            ? ""
            : renderTokensExpression(prev.tokens, null),
          currentEntry: {
            text: clean,
            label: clean,
            isFreshResult: true,
            isPostEquals: false,
          },
        }
      }
      case "MS":
      case "M+":
      case "M-": {
        if (prev.error) return prev
        const val = prev.currentEntry
          ? parseEntryNumber(prev.currentEntry.text)
          : Number(prev.display)
        if (!Number.isFinite(val)) return prev
        const nextMemory =
          action.action === "MS"
            ? val
            : action.action === "M+"
              ? prev.memory + val
              : prev.memory - val
        return {
          ...prev,
          memory: Number.isFinite(nextMemory) ? nextMemory : prev.memory,
          currentEntry: prev.currentEntry
            ? { ...prev.currentEntry, isFreshResult: true }
            : null,
        }
      }
    }
  }

  // After an error, digit, decimal, constant, lparen, backspace, or clear resets cleanly.
  const state = prev.error
    ? action.type === "digit" ||
      action.type === "decimal" ||
      action.type === "constant" ||
      action.type === "lparen" ||
      action.type === "backspace"
      ? { ...createCalculatorState(prev.angleMode), memory: prev.memory }
      : null
    : prev

  if (!state) return prev

  switch (action.type) {
    case "digit": {
      if (!/^\d$/.test(action.digit)) return state
      const startingFresh =
        !state.currentEntry ||
        state.currentEntry.isFreshResult ||
        state.currentEntry.isPostEquals
      const baseTokens = state.currentEntry?.isPostEquals ? [] : state.tokens

      // Discard closed paren result if user starts typing digits without operator
      const cleanedTokens =
        baseTokens.at(-1)?.kind === "rparen" ? [] : baseTokens

      if (startingFresh) {
        return {
          ...state,
          tokens: cleanedTokens,
          display: action.digit,
          expression: renderTokensExpression(cleanedTokens, null),
          currentEntry: {
            text: action.digit,
            isFreshResult: false,
            isPostEquals: false,
          },
        }
      }

      const currentText = state.currentEntry!.text
      const expIndex = currentText.indexOf("e")
      if (expIndex !== -1) {
        const expSignAndDigits = currentText.slice(expIndex + 2)
        if (expSignAndDigits.length >= 3) return state
        const nextText = `${currentText}${action.digit}`
        return {
          ...state,
          display: nextText,
          currentEntry: {
            text: nextText,
            isFreshResult: false,
            isPostEquals: false,
          },
        }
      }

      if (currentText.replace(/[^0-9]/g, "").length >= 16) return state
      const nextText =
        currentText === "0"
          ? action.digit
          : currentText === "-0"
            ? `-${action.digit}`
            : `${currentText}${action.digit}`
      return {
        ...state,
        display: nextText,
        currentEntry: {
          text: nextText,
          isFreshResult: false,
          isPostEquals: false,
        },
      }
    }

    case "decimal": {
      const startingFresh =
        !state.currentEntry ||
        state.currentEntry.isFreshResult ||
        state.currentEntry.isPostEquals
      const baseTokens = state.currentEntry?.isPostEquals ? [] : state.tokens
      const cleanedTokens =
        baseTokens.at(-1)?.kind === "rparen" ? [] : baseTokens

      if (startingFresh) {
        return {
          ...state,
          tokens: cleanedTokens,
          display: "0.",
          expression: renderTokensExpression(cleanedTokens, null),
          currentEntry: {
            text: "0.",
            isFreshResult: false,
            isPostEquals: false,
          },
        }
      }
      const cur = state.currentEntry!.text
      if (cur.includes(".") || cur.includes("e")) return state
      const nextText = `${cur}.`
      return {
        ...state,
        display: nextText,
        currentEntry: {
          text: nextText,
          isFreshResult: false,
          isPostEquals: false,
        },
      }
    }

    case "exp": {
      const entryText = state.currentEntry?.isPostEquals
        ? formatCalculatorNumber(parseEntryNumber(state.currentEntry.text))
        : state.currentEntry
          ? formatCalculatorNumber(parseEntryNumber(state.currentEntry.text))
          : state.display
      const baseTokens = state.currentEntry?.isPostEquals ? [] : state.tokens
      if (entryText.includes("e")) return state
      const nextText = `${entryText}e+`
      return {
        ...state,
        tokens: baseTokens,
        display: nextText,
        expression: renderTokensExpression(baseTokens, null),
        currentEntry: {
          text: nextText,
          isFreshResult: false,
          isPostEquals: false,
        },
      }
    }

    case "backspace": {
      if (!state.currentEntry || state.currentEntry.isFreshResult) return state
      const cur = state.currentEntry.text
      const expIndex = cur.indexOf("e")
      let nextText: string
      if (expIndex !== -1 && cur.length <= expIndex + 2) {
        nextText = cur.slice(0, expIndex)
      } else if (
        cur.length <= 1 ||
        (cur.length === 2 && cur.startsWith("-"))
      ) {
        nextText = "0"
      } else {
        nextText = cur.slice(0, -1)
      }
      return {
        ...state,
        display: nextText,
        currentEntry: {
          text: nextText,
          isFreshResult: false,
          isPostEquals: false,
        },
      }
    }

    case "toggleSign": {
      if (state.tokens.at(-1)?.kind === "rparen" && !state.currentEntry) {
        const openIdx = findMatchingOpenParen(state.tokens)
        if (openIdx !== -1) {
          const innerEval = evaluateTokenExpression(
            state.tokens.slice(openIdx)
          )
          if (!innerEval.ok) return withError(state, innerEval.error)
          const innerExpr = renderTokensExpression(state.tokens.slice(openIdx), null)
          const negated = innerEval.value === 0 ? 0 : -innerEval.value
          const clean = formatCalculatorNumber(negated)
          const prefixTokens = state.tokens.slice(0, openIdx)
          const nextEntry: CalculatorEntry = {
            text: clean,
            label: `negate${innerExpr}`,
            isFreshResult: true,
            isPostEquals: false,
          }
          return {
            ...state,
            tokens: prefixTokens,
            display: clean,
            expression: renderTokensExpression(prefixTokens, nextEntry),
            currentEntry: nextEntry,
          }
        }
      }

      const activeText = state.currentEntry?.text ?? state.display
      const expIdx = activeText.indexOf("e")
      if (expIdx !== -1 && state.currentEntry && !state.currentEntry.isFreshResult) {
        const signChar = activeText[expIdx + 1]
        const nextSign = signChar === "-" ? "+" : "-"
        const nextText = `${activeText.slice(0, expIdx + 1)}${nextSign}${activeText.slice(expIdx + 2)}`
        return {
          ...state,
          display: nextText,
          currentEntry: { ...state.currentEntry, text: nextText },
        }
      }

      const num = parseEntryNumber(activeText)
      if (!Number.isFinite(num) || num === 0) return state
      const negated = -num
      const clean = formatCalculatorNumber(negated)
      const prevLabel = state.currentEntry?.label
      const nextEntry: CalculatorEntry = {
        text: clean,
        label: prevLabel ? `negate(${prevLabel})` : undefined,
        isFreshResult: Boolean(state.currentEntry?.isFreshResult),
        isPostEquals: false,
      }
      return {
        ...state,
        tokens: state.currentEntry?.isPostEquals ? [] : state.tokens,
        display: clean,
        expression: nextEntry.label
          ? renderTokensExpression(
              state.currentEntry?.isPostEquals ? [] : state.tokens,
              nextEntry
            )
          : state.expression,
        currentEntry: nextEntry,
      }
    }

    case "constant": {
      const val = action.constant === "pi" ? Math.PI : Math.E
      const exactText = String(val)
      const baseTokens = state.currentEntry?.isPostEquals
        ? []
        : state.tokens.at(-1)?.kind === "rparen"
          ? []
          : state.tokens
      const entry: CalculatorEntry = {
        text: exactText,
        label: action.constant === "pi" ? "π" : "e",
        isFreshResult: true,
        isPostEquals: false,
      }
      return {
        ...state,
        tokens: baseTokens,
        display: exactText,
        expression: renderTokensExpression(baseTokens, entry),
        currentEntry: entry,
      }
    }

    case "unary": {
      if (state.tokens.at(-1)?.kind === "rparen" && !state.currentEntry) {
        const openIdx = findMatchingOpenParen(state.tokens)
        if (openIdx !== -1) {
          const groupTokens = state.tokens.slice(openIdx)
          const groupEval = evaluateTokenExpression(groupTokens)
          if (!groupEval.ok) return withError(state, groupEval.error)
          const res = applyUnaryMath(groupEval.value, action.op, state.angleMode)
          if (!res.ok) return withError(state, res.error)
          const innerLabel = renderTokensExpression(groupTokens.slice(1, -1), null)
          const label = UNARY_DISPLAY[action.op](innerLabel)
          const clean = formatCalculatorNumber(res.value)
          const prefixTokens = state.tokens.slice(0, openIdx)
          const entry: CalculatorEntry = {
            text: clean,
            label,
            isFreshResult: true,
            isPostEquals: false,
          }
          return {
            ...state,
            tokens: prefixTokens,
            display: clean,
            expression: renderTokensExpression(prefixTokens, entry),
            currentEntry: entry,
          }
        }
      }

      const baseTokens = state.currentEntry?.isPostEquals ? [] : state.tokens
      const { value, label: operandLabel } = readCurrentNumericForAction(state)
      const res = applyUnaryMath(value, action.op, state.angleMode)
      if (!res.ok) return withError(state, res.error)
      const clean = formatCalculatorNumber(res.value)
      const nextLabel = UNARY_DISPLAY[action.op](operandLabel)
      const entry: CalculatorEntry = {
        text: clean,
        label: nextLabel,
        isFreshResult: true,
        isPostEquals: false,
      }
      return {
        ...state,
        tokens: baseTokens,
        display: clean,
        expression: renderTokensExpression(baseTokens, entry),
        currentEntry: entry,
      }
    }

    case "percent": {
      const baseTokens = state.currentEntry?.isPostEquals ? [] : state.tokens
      const { value: xVal, label: xLabel } = readCurrentNumericForAction(state)

      const lastToken = baseTokens.at(-1)
      let pctValue = xVal / 100
      if (
        lastToken?.kind === "op" &&
        (lastToken.op === "+" || lastToken.op === "-")
      ) {
        const leftEval = evaluateTokenExpression(baseTokens.slice(0, -1))
        if (leftEval.ok) {
          pctValue = leftEval.value * (xVal / 100)
        }
      }

      const finite = checkFinite(pctValue)
      if (!finite.ok) return withError(state, finite.error)
      const clean = formatCalculatorNumber(finite.value)
      const entry: CalculatorEntry = {
        text: clean,
        label: `${xLabel}%`,
        isFreshResult: true,
        isPostEquals: false,
      }
      return {
        ...state,
        tokens: baseTokens,
        display: clean,
        expression: renderTokensExpression(baseTokens, entry),
        currentEntry: entry,
      }
    }

    case "lparen": {
      const baseTokens = state.currentEntry?.isPostEquals ? [] : [...state.tokens]
      if (state.currentEntry && !state.currentEntry.isPostEquals) {
        const committed = normalizeCommittedEntry(state.currentEntry)
        baseTokens.push(
          { kind: "number", value: committed.value, label: committed.label },
          { kind: "op", op: "*" }
        )
      } else if (baseTokens.at(-1)?.kind === "rparen") {
        baseTokens.push({ kind: "op", op: "*" })
      }
      baseTokens.push({ kind: "lparen" })
      return {
        ...state,
        tokens: baseTokens,
        display: "0",
        expression: renderTokensExpression(baseTokens, null),
        currentEntry: null,
      }
    }

    case "rparen": {
      const openCount = countOpenParens(state.tokens)
      if (openCount <= 0) return state
      const nextTokens = [...state.tokens]
      if (state.currentEntry) {
        const committed = normalizeCommittedEntry(state.currentEntry)
        nextTokens.push({
          kind: "number",
          value: committed.value,
          label: committed.label,
        })
      } else if (nextTokens.at(-1)?.kind === "op") {
        nextTokens.pop()
      } else if (nextTokens.at(-1)?.kind === "lparen") {
        nextTokens.push({ kind: "number", value: 0, label: "0" })
      }
      nextTokens.push({ kind: "rparen" })
      const openIdx = findMatchingOpenParen(nextTokens)
      const groupEval =
        openIdx !== -1
          ? evaluateTokenExpression(nextTokens.slice(openIdx))
          : evaluateTokenExpression(nextTokens)
      if (!groupEval.ok) return withError(state, groupEval.error)
      return {
        ...state,
        tokens: nextTokens,
        display: formatCalculatorNumber(groupEval.value),
        expression: renderTokensExpression(nextTokens, null),
        currentEntry: null,
      }
    }

    case "binary": {
      const nextTokens = state.currentEntry?.isPostEquals
        ? []
        : [...state.tokens]
      if (state.currentEntry) {
        const committed = normalizeCommittedEntry(state.currentEntry)
        nextTokens.push({
          kind: "number",
          value: committed.value,
          label: committed.label,
        })
        nextTokens.push({ kind: "op", op: action.op })
      } else if (nextTokens.length === 0) {
        const parsed = Number(state.display)
        const val = Number.isFinite(parsed) ? parsed : 0
        nextTokens.push(
          { kind: "number", value: val, label: formatCalculatorNumber(val) },
          { kind: "op", op: action.op }
        )
      } else if (nextTokens.at(-1)?.kind === "op") {
        nextTokens[nextTokens.length - 1] = { kind: "op", op: action.op }
      } else if (nextTokens.at(-1)?.kind === "lparen") {
        nextTokens.push(
          { kind: "number", value: 0, label: "0" },
          { kind: "op", op: action.op }
        )
      } else {
        // After rparen
        nextTokens.push({ kind: "op", op: action.op })
      }

      return {
        ...state,
        tokens: nextTokens,
        expression: renderTokensExpression(nextTokens, null),
        currentEntry: null,
      }
    }

    case "equals": {
      if (state.tokens.length === 0) {
        if (!state.currentEntry) return state
        const committed = normalizeCommittedEntry(state.currentEntry)
        const clean = formatCalculatorNumber(committed.value)
        return {
          ...state,
          display: clean,
          expression: state.currentEntry.label ?? clean,
          tokens: [],
          currentEntry: {
            text: clean,
            isFreshResult: true,
            isPostEquals: true,
          },
        }
      }

      const finalTokens = [...state.tokens]
      if (state.currentEntry) {
        const committed = normalizeCommittedEntry(state.currentEntry)
        finalTokens.push({
          kind: "number",
          value: committed.value,
          label: committed.label,
        })
      } else if (finalTokens.at(-1)?.kind === "op") {
        const parsed = Number(state.display)
        const fallback = Number.isFinite(parsed) ? parsed : 0
        finalTokens.push({
          kind: "number",
          value: fallback,
          label: formatCalculatorNumber(fallback),
        })
      } else if (finalTokens.at(-1)?.kind === "lparen") {
        finalTokens.push({ kind: "number", value: 0, label: "0" })
      }

      const remainingOpens = countOpenParens(finalTokens)
      for (let i = 0; i < remainingOpens; i++) {
        finalTokens.push({ kind: "rparen" })
      }

      const result = evaluateTokenExpression(finalTokens)
      if (!result.ok) return withError(state, result.error)
      const clean = formatCalculatorNumber(result.value)
      return {
        ...state,
        tokens: [],
        display: clean,
        expression: renderTokensExpression(finalTokens, null),
        currentEntry: {
          text: clean,
          isFreshResult: true,
          isPostEquals: true,
        },
        error: null,
      }
    }
  }
}
