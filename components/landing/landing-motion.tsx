"use client"

import type { ReactNode } from "react"
import { motion, useReducedMotion } from "motion/react"

import { cn } from "@/lib/utils"

const LANDING_EASE = [0.22, 1, 0.36, 1] as const

type LandingRevealProps = {
  children: ReactNode
  className?: string
  delay?: number
}

export function LandingReveal({
  children,
  className,
  delay = 0,
}: LandingRevealProps) {
  const prefersReduced = useReducedMotion()

  if (prefersReduced) {
    return <div className={cn(className)}>{children}</div>
  }

  return (
    <motion.div
      className={cn(className)}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.18 }}
      transition={{ duration: 0.45, delay, ease: LANDING_EASE }}
    >
      {children}
    </motion.div>
  )
}

type LandingStaggerProps = {
  children: ReactNode
  className?: string
}

export function LandingStagger({ children, className }: LandingStaggerProps) {
  const prefersReduced = useReducedMotion()

  if (prefersReduced) {
    return <div className={cn(className)}>{children}</div>
  }

  return (
    <motion.div
      className={cn(className)}
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.045,
          },
        },
      }}
    >
      {children}
    </motion.div>
  )
}

type LandingStaggerItemProps = {
  children: ReactNode
  className?: string
}

export function LandingStaggerItem({
  children,
  className,
}: LandingStaggerItemProps) {
  const prefersReduced = useReducedMotion()

  if (prefersReduced) {
    return <div className={cn(className)}>{children}</div>
  }

  return (
    <motion.div
      className={cn(className)}
      variants={{
        hidden: { opacity: 0, y: 14 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.27, ease: LANDING_EASE },
        },
      }}
    >
      {children}
    </motion.div>
  )
}
