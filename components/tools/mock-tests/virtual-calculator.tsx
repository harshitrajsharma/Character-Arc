"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { XIcon } from "lucide-react"

import {
  applyCalculatorAction,
  createCalculatorState,
  type CalculatorAction,
  type CalculatorState,
} from "@/lib/tools/mock-tests/tcs-calculator-engine"
import { cn } from "@/lib/utils"

interface VirtualCalculatorProps {
  isOpen: boolean
  onClose: () => void
}

const KEY_BASE_CLASS =
  "flex h-8 cursor-pointer items-center justify-center rounded-[3px] border border-(--cbt-calc-key-border) border-b-2 bg-(--cbt-calc-key) px-0.5 font-sans text-[11px] font-medium text-(--cbt-calc-key-foreground) transition-colors select-none hover:bg-(--cbt-calc-key-hover) active:translate-y-px focus-visible:outline-2 focus-visible:outline-(--cbt-calc-header)"

const DANGER_KEY_CLASS =
  "flex h-8 cursor-pointer items-center justify-center rounded-[3px] border border-(--cbt-calc-danger-border) border-b-2 bg-(--cbt-calc-danger) px-1 font-sans text-xs font-bold text-white transition-colors select-none hover:bg-(--cbt-calc-danger-hover) active:translate-y-px focus-visible:outline-2 focus-visible:outline-(--cbt-calc-header)"

const DIGIT_KEY_CLASS =
  "flex h-8 cursor-pointer items-center justify-center rounded-[3px] border border-(--cbt-calc-key-border) border-b-2 bg-white px-1 font-sans text-[13px] font-bold text-slate-950 transition-colors select-none hover:bg-(--cbt-calc-key-hover) active:translate-y-px focus-visible:outline-2 focus-visible:outline-(--cbt-calc-header)"

function clampPosition(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number } {
  const maxX = Math.max(0, window.innerWidth - width)
  const maxY = Math.max(0, window.innerHeight - height)
  return {
    x: Math.max(0, Math.min(maxX, x)),
    y: Math.max(0, Math.min(maxY, y)),
  }
}

export function VirtualCalculator({ isOpen, onClose }: VirtualCalculatorProps) {
  const [calcState, setCalcState] = useState<CalculatorState>(() =>
    createCalculatorState("Deg")
  )
  const [isHelpOpen, setIsHelpOpen] = useState(false)
  const [isMinimized, setIsMinimized] = useState(false)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null)

  const calcRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    posX: number
    posY: number
    width: number
    height: number
  } | null>(null)

  const dispatch = useCallback((action: CalculatorAction) => {
    setCalcState((prev) => applyCalculatorAction(prev, action))
  }, [])

  useEffect(() => {
    if (!isOpen) return

    function handlePointerMove(e: PointerEvent) {
      const drag = dragRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      setPosition(
        clampPosition(drag.posX + dx, drag.posY + dy, drag.width, drag.height)
      )
    }

    function handlePointerEnd(e: PointerEvent) {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) {
        dragRef.current = null
      }
    }

    function handleResize() {
      const el = calcRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      setPosition((prev) =>
        prev ? clampPosition(prev.x, prev.y, rect.width, rect.height) : prev
      )
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerEnd)
    window.addEventListener("pointercancel", handlePointerEnd)
    window.addEventListener("resize", handleResize)
    return () => {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerEnd)
      window.removeEventListener("pointercancel", handlePointerEnd)
      window.removeEventListener("resize", handleResize)
    }
  }, [isOpen])

  if (!isOpen) return null

  function handleHeaderPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return
    if (e.pointerType === "mouse" && e.button !== 0) return
    const rect = calcRef.current?.getBoundingClientRect()
    const posX = rect ? rect.left : Math.max(12, window.innerWidth - 500)
    const posY = rect ? rect.top : 72
    const width = rect ? rect.width : 488
    const height = rect ? rect.height : 340
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      posX,
      posY,
      width,
      height,
    }
  }

  function handleCalculatorKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement | null
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    ) {
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return

    let handled = true
    if (/^\d$/.test(e.key)) {
      dispatch({ type: "digit", digit: e.key })
    } else if (e.key === ".") {
      dispatch({ type: "decimal" })
    } else if (e.key === "+") {
      dispatch({ type: "binary", op: "+" })
    } else if (e.key === "-") {
      dispatch({ type: "binary", op: "-" })
    } else if (e.key === "*") {
      dispatch({ type: "binary", op: "*" })
    } else if (e.key === "/") {
      dispatch({ type: "binary", op: "/" })
    } else if (e.key === "(") {
      dispatch({ type: "lparen" })
    } else if (e.key === ")") {
      dispatch({ type: "rparen" })
    } else if (e.key === "%") {
      dispatch({ type: "percent" })
    } else if (e.key === "=" || e.key === "Enter") {
      if (target?.tagName === "BUTTON" && e.key === "Enter") {
        handled = false
      } else {
        dispatch({ type: "equals" })
      }
    } else if (e.key === "Backspace") {
      dispatch({ type: "backspace" })
    } else if (e.key === "Escape") {
      if (isHelpOpen) setIsHelpOpen(false)
      else dispatch({ type: "clear" })
    } else {
      handled = false
    }

    if (handled) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  const positionStyle: React.CSSProperties | undefined = position
    ? { left: `${position.x}px`, top: `${position.y}px` }
    : undefined

  return (
    <div
      ref={calcRef}
      role="dialog"
      aria-label="Scientific Calculator"
      data-cbt-theme="light"
      data-tcs-calculator="true"
      data-minimized={isMinimized ? "true" : "false"}
      tabIndex={-1}
      onKeyDown={handleCalculatorKeyDown}
      style={positionStyle}
      className={cn(
        "cbt-exam-root fixed z-50 w-[492px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[3px] border border-(--cbt-calc-shell-border) bg-(--cbt-calc-shell) text-slate-900 shadow-2xl select-none focus:outline-none",
        isMinimized && "w-72",
        !position && "top-16 right-6"
      )}
    >
      {/* Draggable Blue TCS iON Title Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        data-calc-drag-handle="true"
        className="flex h-9 cursor-move items-center justify-between gap-2 bg-(--cbt-calc-header) px-3 text-(--cbt-calc-header-foreground)"
      >
        <span className="truncate font-sans text-[13px] font-normal tracking-tight">
          Scientific Calculator
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-pressed={isHelpOpen}
            onClick={() => {
              setIsHelpOpen((open) => !open)
              if (isMinimized) setIsMinimized(false)
            }}
            className="cursor-pointer rounded-[3px] bg-(--cbt-calc-help) px-2.5 py-0.5 text-[11px] font-bold text-white transition-colors hover:bg-(--cbt-calc-help-hover) focus-visible:outline-2 focus-visible:outline-white"
          >
            Help
          </button>

          <button
            type="button"
            aria-label={
              isMinimized ? "Restore Calculator" : "Minimize Calculator"
            }
            aria-expanded={!isMinimized}
            onClick={() => setIsMinimized((prev) => !prev)}
            className="flex size-6 cursor-pointer items-center justify-center rounded-[3px] text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
          >
            <span
              aria-hidden="true"
              className="font-mono text-sm leading-none font-bold"
            >
              {isMinimized ? "▢" : "_"}
            </span>
          </button>

          <button
            type="button"
            aria-label="Close Calculator"
            onClick={onClose}
            className="flex size-6 cursor-pointer items-center justify-center rounded-[3px] text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
          >
            <XIcon aria-hidden="true" className="size-4 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {!isMinimized ? (
        <div className="space-y-2 p-2.5">
          {isHelpOpen ? (
            <section
              aria-label="Scientific Calculator Help"
              data-calc-help-panel="true"
              className="space-y-2.5 rounded-[3px] border border-(--cbt-calc-screen-border) bg-(--cbt-calc-screen) p-3 text-[11px] leading-relaxed text-slate-800"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <h2 className="text-xs font-bold text-slate-900">
                  TCS iON Scientific Calculator Guide
                </h2>
                <button
                  type="button"
                  onClick={() => setIsHelpOpen(false)}
                  className="cursor-pointer rounded-[2px] border border-(--cbt-calc-key-border) bg-(--cbt-calc-key) px-2 py-0.5 text-[11px] font-semibold text-slate-800 hover:bg-(--cbt-calc-key-hover)"
                >
                  Back to Calculator
                </button>
              </div>
              <ul className="space-y-1.5">
                <li>
                  <strong className="font-semibold text-slate-950">
                    Postfix Unary Functions:
                  </strong>{" "}
                  Enter the number first, then press a function key (e.g.{" "}
                  <code className="font-mono">30 → sin</code> gives{" "}
                  <code className="font-mono">0.5</code> in{" "}
                  <code className="font-mono">Deg</code> mode).
                </li>
                <li>
                  <strong className="font-semibold text-slate-950">
                    Powers, Roots &amp; Logs:
                  </strong>{" "}
                  <code className="font-mono">2 → xʸ → 10 → =</code> (1024);{" "}
                  <code className="font-mono">16 → ʸ√x → 4 → =</code> (2);{" "}
                  <code className="font-mono">8 → logᵧx → 2 → =</code> (3);{" "}
                  <code className="font-mono">2.5 → Exp → 3 → =</code> (2500).
                </li>
                <li>
                  <strong className="font-semibold text-slate-950">
                    Parentheses &amp; Precedence:
                  </strong>{" "}
                  Supports nested parentheses and standard order of operations
                  (e.g. <code className="font-mono">(2 + 3) * 4 = 20</code>).
                </li>
                <li>
                  <strong className="font-semibold text-slate-950">
                    Memory Controls:
                  </strong>{" "}
                  <code className="font-mono">MC</code> clears memory,{" "}
                  <code className="font-mono">MR</code> recalls memory,{" "}
                  <code className="font-mono">MS</code> stores current value,{" "}
                  <code className="font-mono">M+</code> /{" "}
                  <code className="font-mono">M-</code> adds or subtracts from
                  memory.
                </li>
              </ul>
            </section>
          ) : (
            <>
              {/* Dual Read-Only Displays */}
              <div className="space-y-1.5">
                <div
                  role="textbox"
                  aria-readonly="true"
                  aria-label="Calculator expression"
                  data-calc-expression="true"
                  className="flex h-8 w-full items-center justify-end overflow-x-auto rounded-[2px] border border-(--cbt-calc-screen-border) bg-(--cbt-calc-screen) px-2.5 font-mono text-xs whitespace-nowrap text-slate-600 shadow-[inset_0_1px_2px_rgba(0,0,0,0.1)]"
                >
                  {calcState.expression || "\u00A0"}
                </div>
                <div
                  role="textbox"
                  aria-readonly="true"
                  aria-label="Calculator display"
                  data-calc-display="true"
                  className="flex h-9 w-full items-center justify-end overflow-x-auto rounded-[2px] border border-(--cbt-calc-screen-border) bg-(--cbt-calc-screen) px-2.5 font-mono text-lg font-semibold whitespace-nowrap text-slate-950 tabular-nums shadow-[inset_0_1px_2px_rgba(0,0,0,0.1)]"
                >
                  {calcState.display}
                </div>
              </div>

              {/* Control Row: mod | Deg / Rad | MC MR MS M+ M- */}
              <div className="grid grid-cols-11 items-center gap-1">
                <button
                  type="button"
                  onClick={() => dispatch({ type: "binary", op: "mod" })}
                  className={KEY_BASE_CLASS}
                >
                  mod
                </button>

                <div className="col-span-5 flex items-center gap-2 px-1 text-[11px] font-medium text-slate-900">
                  <label className="flex cursor-pointer items-center gap-1">
                    <input
                      type="radio"
                      name="tcs-calc-angle"
                      value="Deg"
                      checked={calcState.angleMode === "Deg"}
                      onChange={() =>
                        dispatch({ type: "angleMode", mode: "Deg" })
                      }
                      className="size-3.5 cursor-pointer accent-blue-600"
                    />
                    <span>Deg</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1">
                    <input
                      type="radio"
                      name="tcs-calc-angle"
                      value="Rad"
                      checked={calcState.angleMode === "Rad"}
                      onChange={() =>
                        dispatch({ type: "angleMode", mode: "Rad" })
                      }
                      className="size-3.5 cursor-pointer accent-blue-600"
                    />
                    <span>Rad</span>
                  </label>
                  {calcState.memory !== 0 ? (
                    <span
                      data-calc-memory-indicator="true"
                      title={`Memory stored: ${calcState.memory}`}
                      className="ml-auto rounded-[2px] border border-(--cbt-calc-key-border) bg-white px-1 py-0.5 font-mono text-[10px] font-bold text-slate-800"
                    >
                      M
                    </span>
                  ) : null}
                </div>

                {(["MC", "MR", "MS", "M+", "M-"] as const).map((memOp) => (
                  <button
                    key={memOp}
                    type="button"
                    onClick={() =>
                      dispatch({ type: "memory", action: memOp })
                    }
                    className={KEY_BASE_CLASS}
                  >
                    {memOp}
                  </button>
                ))}
              </div>

              {/* Exact 11-Column x 5-Row TCS iON Keypad Grid */}
              <div className="grid grid-cols-11 grid-rows-5 gap-1">
                {/* Row 1 */}
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "sinh" })}
                  className={KEY_BASE_CLASS}
                >
                  sinh
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "cosh" })}
                  className={KEY_BASE_CLASS}
                >
                  cosh
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "tanh" })}
                  className={KEY_BASE_CLASS}
                >
                  tanh
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "exp" })}
                  className={KEY_BASE_CLASS}
                >
                  Exp
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "lparen" })}
                  className={KEY_BASE_CLASS}
                >
                  (
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "rparen" })}
                  className={KEY_BASE_CLASS}
                >
                  )
                </button>
                <button
                  type="button"
                  title="Backspace"
                  aria-label="Backspace"
                  onClick={() => dispatch({ type: "backspace" })}
                  className={cn(DANGER_KEY_CLASS, "col-span-2 text-sm")}
                >
                  ←
                </button>
                <button
                  type="button"
                  title="Clear all"
                  onClick={() => dispatch({ type: "clear" })}
                  className={DANGER_KEY_CLASS}
                >
                  C
                </button>
                <button
                  type="button"
                  title="Toggle sign"
                  onClick={() => dispatch({ type: "toggleSign" })}
                  className={DANGER_KEY_CLASS}
                >
                  +/-
                </button>
                <button
                  type="button"
                  title="Square root"
                  onClick={() => dispatch({ type: "unary", op: "sqrt" })}
                  className={KEY_BASE_CLASS}
                >
                  √
                </button>

                {/* Row 2 */}
                <button
                  type="button"
                  aria-label="sinh⁻¹"
                  onClick={() => dispatch({ type: "unary", op: "asinh" })}
                  className={KEY_BASE_CLASS}
                >
                  sinh<sup>-1</sup>
                </button>
                <button
                  type="button"
                  aria-label="cosh⁻¹"
                  onClick={() => dispatch({ type: "unary", op: "acosh" })}
                  className={KEY_BASE_CLASS}
                >
                  cosh<sup>-1</sup>
                </button>
                <button
                  type="button"
                  aria-label="tanh⁻¹"
                  onClick={() => dispatch({ type: "unary", op: "atanh" })}
                  className={KEY_BASE_CLASS}
                >
                  tanh<sup>-1</sup>
                </button>
                <button
                  type="button"
                  aria-label="log₂x"
                  onClick={() => dispatch({ type: "unary", op: "log2" })}
                  className={KEY_BASE_CLASS}
                >
                  log<sub>2</sub>x
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "ln" })}
                  className={KEY_BASE_CLASS}
                >
                  ln
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "log" })}
                  className={KEY_BASE_CLASS}
                >
                  log
                </button>
                {(["7", "8", "9"] as const).map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => dispatch({ type: "digit", digit })}
                    className={DIGIT_KEY_CLASS}
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  title="Divide"
                  onClick={() => dispatch({ type: "binary", op: "/" })}
                  className={KEY_BASE_CLASS}
                >
                  /
                </button>
                <button
                  type="button"
                  title="Percent"
                  onClick={() => dispatch({ type: "percent" })}
                  className={KEY_BASE_CLASS}
                >
                  %
                </button>

                {/* Row 3 */}
                <button
                  type="button"
                  onClick={() => dispatch({ type: "constant", constant: "pi" })}
                  className={KEY_BASE_CLASS}
                >
                  π
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "constant", constant: "e" })}
                  className={KEY_BASE_CLASS}
                >
                  e
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "fact" })}
                  className={KEY_BASE_CLASS}
                >
                  n!
                </button>
                <button
                  type="button"
                  aria-label="logᵧx"
                  onClick={() => dispatch({ type: "binary", op: "logbase" })}
                  className={KEY_BASE_CLASS}
                >
                  log<sub>y</sub>x
                </button>
                <button
                  type="button"
                  aria-label="eˣ"
                  onClick={() => dispatch({ type: "unary", op: "exp" })}
                  className={KEY_BASE_CLASS}
                >
                  e<sup>x</sup>
                </button>
                <button
                  type="button"
                  aria-label="10ˣ"
                  onClick={() => dispatch({ type: "unary", op: "10x" })}
                  className={KEY_BASE_CLASS}
                >
                  10<sup>x</sup>
                </button>
                {(["4", "5", "6"] as const).map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => dispatch({ type: "digit", digit })}
                    className={DIGIT_KEY_CLASS}
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  title="Multiply"
                  onClick={() => dispatch({ type: "binary", op: "*" })}
                  className={KEY_BASE_CLASS}
                >
                  *
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "inv" })}
                  className={KEY_BASE_CLASS}
                >
                  1/x
                </button>

                {/* Row 4 */}
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "sin" })}
                  className={KEY_BASE_CLASS}
                >
                  sin
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "cos" })}
                  className={KEY_BASE_CLASS}
                >
                  cos
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "tan" })}
                  className={KEY_BASE_CLASS}
                >
                  tan
                </button>
                <button
                  type="button"
                  aria-label="xʸ"
                  onClick={() => dispatch({ type: "binary", op: "^" })}
                  className={KEY_BASE_CLASS}
                >
                  x<sup>y</sup>
                </button>
                <button
                  type="button"
                  aria-label="x³"
                  onClick={() => dispatch({ type: "unary", op: "cube" })}
                  className={KEY_BASE_CLASS}
                >
                  x<sup>3</sup>
                </button>
                <button
                  type="button"
                  aria-label="x²"
                  onClick={() => dispatch({ type: "unary", op: "sqr" })}
                  className={KEY_BASE_CLASS}
                >
                  x<sup>2</sup>
                </button>
                {(["1", "2", "3"] as const).map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => dispatch({ type: "digit", digit })}
                    className={DIGIT_KEY_CLASS}
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  title="Subtract"
                  onClick={() => dispatch({ type: "binary", op: "-" })}
                  className={KEY_BASE_CLASS}
                >
                  -
                </button>
                <button
                  type="button"
                  title="Equals"
                  onClick={() => dispatch({ type: "equals" })}
                  className="row-span-2 flex cursor-pointer items-center justify-center rounded-[3px] border border-(--cbt-calc-equals-border) border-b-2 bg-(--cbt-calc-equals) font-sans text-lg font-bold text-white transition-colors select-none hover:bg-(--cbt-calc-equals-hover) active:translate-y-px focus-visible:outline-2 focus-visible:outline-(--cbt-calc-header)"
                >
                  =
                </button>

                {/* Row 5 */}
                <button
                  type="button"
                  aria-label="sin⁻¹"
                  onClick={() => dispatch({ type: "unary", op: "asin" })}
                  className={KEY_BASE_CLASS}
                >
                  sin<sup>-1</sup>
                </button>
                <button
                  type="button"
                  aria-label="cos⁻¹"
                  onClick={() => dispatch({ type: "unary", op: "acos" })}
                  className={KEY_BASE_CLASS}
                >
                  cos<sup>-1</sup>
                </button>
                <button
                  type="button"
                  aria-label="tan⁻¹"
                  onClick={() => dispatch({ type: "unary", op: "atan" })}
                  className={KEY_BASE_CLASS}
                >
                  tan<sup>-1</sup>
                </button>
                <button
                  type="button"
                  aria-label="ʸ√x"
                  onClick={() => dispatch({ type: "binary", op: "yroot" })}
                  className={KEY_BASE_CLASS}
                >
                  <sup>y</sup>√x
                </button>
                <button
                  type="button"
                  title="Cube root"
                  onClick={() => dispatch({ type: "unary", op: "cbrt" })}
                  className={KEY_BASE_CLASS}
                >
                  ∛
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "unary", op: "abs" })}
                  className={KEY_BASE_CLASS}
                >
                  |x|
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "digit", digit: "0" })}
                  className={cn(DIGIT_KEY_CLASS, "col-span-2")}
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "decimal" })}
                  className={DIGIT_KEY_CLASS}
                >
                  .
                </button>
                <button
                  type="button"
                  title="Add"
                  onClick={() => dispatch({ type: "binary", op: "+" })}
                  className={KEY_BASE_CLASS}
                >
                  +
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
