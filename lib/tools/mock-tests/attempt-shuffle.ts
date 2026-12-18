function fnv1a32(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function normalizeSectionKey(section?: string | null): string {
  return typeof section === "string" ? section.trim() : ""
}

export function scrambleQuestionsBySection<
  T extends { section?: string | null; position: number },
>(
  questions: readonly T[],
  attemptId: string,
  sectionOrder?: readonly string[]
): T[] {
  if (questions.length <= 1) {
    return questions.map((question, index) => ({
      ...question,
      position: index + 1,
    }))
  }

  const groups = new Map<string, T[]>()
  for (const question of questions) {
    const key = normalizeSectionKey(question.section)
    const bucket = groups.get(key)
    if (bucket) {
      bucket.push(question)
    } else {
      groups.set(key, [question])
    }
  }

  const orderedKeys: string[] = []
  const seen = new Set<string>()
  if (sectionOrder) {
    for (const rawKey of sectionOrder) {
      const key = normalizeSectionKey(rawKey)
      if (!seen.has(key) && groups.has(key)) {
        seen.add(key)
        orderedKeys.push(key)
      }
    }
  }
  for (const key of groups.keys()) {
    if (!seen.has(key)) {
      seen.add(key)
      orderedKeys.push(key)
    }
  }

  const result: T[] = []
  for (const sectionKey of orderedKeys) {
    const bucket = [...(groups.get(sectionKey) ?? [])]
    const rng = mulberry32(fnv1a32(`${attemptId}:${sectionKey}`))
    for (let i = bucket.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      const temp = bucket[i]!
      bucket[i] = bucket[j]!
      bucket[j] = temp
    }
    for (const question of bucket) {
      result.push({
        ...question,
        position: result.length + 1,
      })
    }
  }

  return result
}
