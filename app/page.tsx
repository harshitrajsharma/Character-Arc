import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { getVerifiedClaims } from "@/lib/auth/session"
import { LandingPage } from "@/components/landing/landing-page"

export const metadata: Metadata = {
  title: {
    absolute: "Character Arc — AI-First Exam Prep & CBT Mock Tests",
  },
  description:
    "Free exam preparation workspace and TCS iON–style CBT mock exam room for Indian competitive exams. Chat with ChatGPT, Claude, or Gemini to run your full Learn → Revise → Practice → Test loop with shared multi-exam subjects, a reusable Question Bank, Practice Room, and Attempt Mastery Matrix — no API keys needed.",
}

export default async function HomePage() {
  const claims = await getVerifiedClaims()

  if (claims) {
    redirect("/workspace")
  }

  return <LandingPage />
}
