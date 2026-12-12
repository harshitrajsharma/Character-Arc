import { ToolActionExecutionError } from "./errors"

type RunBinding = {
  actorId: string | null
  actionKey: string
  handlerVersion: string
  inputHash: string
}

/** Check the key's binding before replaying or replacing a failed reservation. */
export function assertToolRunBinding(run: RunBinding, expected: RunBinding) {
  if (
    run.actorId !== expected.actorId ||
    run.actionKey !== expected.actionKey ||
    run.handlerVersion !== expected.handlerVersion ||
    run.inputHash !== expected.inputHash
  ) {
    throw new ToolActionExecutionError(
      "This idempotency key was already used for a different action or input.",
      "INVALID_INPUT"
    )
  }
}
