"use client"

import * as React from "react"
import type {
  SettingsDestination,
  SettingsSectionKey,
} from "./settings-destination"

export type SettingsContextType = {
  isOpen: boolean
  openSettings: (
    destination?: SettingsDestination | SettingsSectionKey,
    workspaceSlug?: string,
    trigger?: HTMLElement | null
  ) => void
}

export const SettingsContext = React.createContext<SettingsContextType | null>(
  null
)

export function useOptionalSettings() {
  return React.useContext(SettingsContext)
}

export function useSettings() {
  const context = React.useContext(SettingsContext)
  if (!context)
    throw new Error("useSettings must be used within a SettingsProvider")
  return context
}
