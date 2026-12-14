import type { AttemptAnswerDraft } from "./attempt-answer-queue"

const databaseName = "character-arc-exam-room"
const storeName = "attempt-answer-drafts"
const releasingAttemptLocks = new Map<string, Promise<unknown>>()

export type AttemptLocalPosition = {
  questionId: string
  marked: string[]
  visited: string[]
}

export type AttemptDraftSession =
  | { kind: "busy" }
  | { kind: "unavailable" }
  | {
      kind: "ready"
      draft: AttemptAnswerDraft | null
      position: AttemptLocalPosition | null
      persistPosition: (position: AttemptLocalPosition | null) => Promise<void>
      persist: (draft: AttemptAnswerDraft | null) => Promise<void>
    }

function openDraftDatabase(signal: AbortSignal) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(databaseName, 1)
    let blocked = false
    opening.onupgradeneeded = () => opening.result.createObjectStore(storeName)
    opening.onerror = () => reject(opening.error)
    opening.onblocked = () => {
      blocked = true
      reject(new Error("The local answer store is blocked."))
    }
    opening.onsuccess = () => {
      if (signal.aborted || blocked) {
        opening.result.close()
        reject(new Error("The local answer store was closed."))
      } else {
        opening.result.onversionchange = () => opening.result.close()
        resolve(opening.result)
      }
    }
  })
}

function readStored<T>(db: IDBDatabase, key: string) {
  return new Promise<T | undefined>((resolve, reject) => {
    const reading = db.transaction(storeName).objectStore(storeName).get(key)
    reading.onsuccess = () => resolve(reading.result as T | undefined)
    reading.onerror = () => reject(reading.error)
  })
}

async function readDraft(db: IDBDatabase, attemptId: string) {
  const draft = await readStored<AttemptAnswerDraft>(db, attemptId)
  return draft?.version === 1 ? draft : null
}

function writeDraft(
  db: IDBDatabase,
  attemptId: string,
  draft: AttemptAnswerDraft | AttemptLocalPosition | null
) {
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite")
    const store = transaction.objectStore(storeName)
    if (draft) store.put(draft, attemptId)
    else store.delete(attemptId)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function readAttemptDraftOnDevice(
  attemptId: string,
  signal: AbortSignal
) {
  if (signal.aborted || !globalThis.indexedDB) return null
  const db = await openDraftDatabase(signal)
  try {
    return await readDraft(db, attemptId)
  } finally {
    db.close()
  }
}

export async function openAttemptDraft(
  attemptId: string,
  signal: AbortSignal
): Promise<AttemptDraftSession> {
  if (signal.aborted || !globalThis.indexedDB || !navigator.locks)
    return { kind: "unavailable" }

  // A remount in this document can start before the browser has released its
  // aborted predecessor's lock. Locks held by other tabs still return busy.
  const previousRelease = releasingAttemptLocks.get(attemptId)
  if (previousRelease) await previousRelease
  if (signal.aborted) return { kind: "unavailable" }

  // A single local writer prevents two tabs from replacing each other's draft.
  // The database revision still protects concurrent browsers and devices.
  const acquired = Promise.withResolvers<boolean>()
  const released = Promise.withResolvers<void>()
  const lockRequest = navigator.locks
    .request(
      `character-arc-exam:${attemptId}`,
      { ifAvailable: true },
      async (lock) => {
        acquired.resolve(!!lock)
        if (lock) await released.promise
      }
    )
    .catch(() =>
      acquired.reject(new Error("The local exam lock is unavailable."))
    )
  signal.addEventListener(
    "abort",
    () => {
      releasingAttemptLocks.set(attemptId, lockRequest)
      released.resolve()
      void lockRequest.then(() => {
        if (releasingAttemptLocks.get(attemptId) === lockRequest)
          releasingAttemptLocks.delete(attemptId)
      })
    },
    { once: true }
  )

  let db: IDBDatabase | undefined
  try {
    if (!(await acquired.promise)) return { kind: "busy" }
    db = await openDraftDatabase(signal)
    if (signal.aborted) {
      db.close()
      return { kind: "unavailable" }
    }
    const opened = db
    signal.addEventListener("abort", () => opened.close(), { once: true })
    const positionKey = `position:${attemptId}`
    const [draft, position] = await Promise.all([
      readDraft(opened, attemptId),
      readStored<AttemptLocalPosition>(opened, positionKey),
    ])
    return {
      kind: "ready",
      draft,
      position: position ?? null,
      persistPosition: (next) => writeDraft(opened, positionKey, next),
      persist: (next) => writeDraft(opened, attemptId, next),
    }
  } catch {
    db?.close()
    released.resolve()
    return { kind: "unavailable" }
  }
}
