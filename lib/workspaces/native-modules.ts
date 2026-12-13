export const nativeLearningModuleKeys = ["core.exam-prep", "core.mock-tests"] as const

export function isNativeLearningModule(key: string) {
  return nativeLearningModuleKeys.some((nativeKey) => nativeKey === key)
}
