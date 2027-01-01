/**
 * Dev-Only Indian Banking Demo Data Seeder
 *
 * SAFETY: Refuses to run unless BOTH DATABASE_URL and NEXT_PUBLIC_SUPABASE_URL
 * target the dev Supabase project `geewbfspubezymhiiydm` and `--confirm` is passed.
 *
 * Usage:
 *   BANKING_DEMO_PASSWORD="<strong-password>" bun run scripts/seed-banking-demo.ts --confirm
 */
import crypto from "node:crypto"
import { parseArgs } from "node:util"
import { createClient } from "@supabase/supabase-js"
import { prisma } from "../lib/prisma"
import {
  AssessmentStatus,
  AttemptStatus,
  BlockStatus,
  BlockVisibility,
  ContentStatus,
  EvidenceSourceType,
  ExamScheduleStatus,
  FoundationLevel,
  PracticeSessionSource,
  PracticeSessionStatus,
  QuestionKind,
  ScheduledTestScope,
  ScheduledTestStatus,
  ToolInstallationStatus,
  ToolReleaseStatus,
  UserBlockStatus,
  WorkspaceKind,
  WorkspaceRole,
  type Prisma,
} from "../generated/prisma/client"
import { ensureToolDefaultGrants } from "../lib/tools/installation-grants"
import { publishAssessmentVersion } from "../lib/tools/mock-tests/publication"
import type { ToolManifest } from "../lib/tools/contracts"

const DEV_PROJECT_REF = "geewbfspubezymhiiydm"
const DEMO_EMAIL = "demo.banking@characterarc.xyz"
const DEMO_DISPLAY_NAME = "Aarav Sharma"
const DEMO_WORKSPACE_SLUG = "banking-prep-demo"
const DEMO_WORKSPACE_NAME = "Aarav's Prep"

const DI_BAR_CHART_SVG = [
  "```svg",
  '<svg width="460" height="155" viewBox="0 0 460 155" xmlns="http://www.w3.org/2000/svg" font-family="sans-serif" font-size="11">',
  "  <title>Quarterly Home Loan Disbursements (₹ Crore)</title>",
  '  <line x1="55" y1="125" x2="430" y2="125" stroke="currentColor" stroke-width="1.5" />',
  '  <line x1="55" y1="18" x2="55" y2="125" stroke="currentColor" stroke-width="1.5" />',
  '  <line x1="55" y1="90" x2="430" y2="90" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="4 3" />',
  '  <line x1="55" y1="55" x2="430" y2="55" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="4 3" />',
  '  <text x="48" y="128" fill="currentColor" text-anchor="end">0</text>',
  '  <text x="48" y="93" fill="currentColor" text-anchor="end">150</text>',
  '  <text x="48" y="58" fill="currentColor" text-anchor="end">300</text>',
  '  <rect x="85" y="69" width="44" height="56" rx="4" fill="currentColor" fill-opacity="0.72" />',
  '  <text x="107" y="63" fill="currentColor" text-anchor="middle" font-weight="600">240</text>',
  '  <text x="107" y="142" fill="currentColor" text-anchor="middle">Q1</text>',
  '  <rect x="172" y="55" width="44" height="70" rx="4" fill="currentColor" fill-opacity="0.88" />',
  '  <text x="194" y="49" fill="currentColor" text-anchor="middle" font-weight="600">300</text>',
  '  <text x="194" y="142" fill="currentColor" text-anchor="middle">Q2</text>',
  '  <rect x="259" y="62" width="44" height="63" rx="4" fill="currentColor" fill-opacity="0.72" />',
  '  <text x="281" y="56" fill="currentColor" text-anchor="middle" font-weight="600">270</text>',
  '  <text x="281" y="142" fill="currentColor" text-anchor="middle">Q3</text>',
  '  <rect x="346" y="41" width="44" height="84" rx="4" fill="currentColor" fill-opacity="0.88" />',
  '  <text x="368" y="35" fill="currentColor" text-anchor="middle" font-weight="600">360</text>',
  '  <text x="368" y="142" fill="currentColor" text-anchor="middle">Q4</text>',
  '  <text x="242" y="12" fill="currentColor" text-anchor="middle" font-weight="600">Home Loan Disbursements (₹ Crore) — FY25</text>',
  "</svg>",
  "```",
].join("\n")

const DI_LINE_CHART_SVG = [
  "```svg",
  '<svg width="460" height="150" viewBox="0 0 460 150" xmlns="http://www.w3.org/2000/svg" font-family="sans-serif" font-size="11">',
  "  <title>Digital Deposit Growth (₹ Crore)</title>",
  '  <line x1="55" y1="120" x2="430" y2="120" stroke="currentColor" stroke-width="1.5" />',
  '  <line x1="55" y1="22" x2="55" y2="120" stroke="currentColor" stroke-width="1.5" />',
  '  <line x1="55" y1="86" x2="430" y2="86" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="4 3" />',
  '  <line x1="55" y1="52" x2="430" y2="52" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="4 3" />',
  '  <polyline fill="none" stroke="currentColor" stroke-width="2.5" points="95,96 185,78 275,64 365,38" />',
  '  <circle cx="95" cy="96" r="4" fill="currentColor" />',
  '  <circle cx="185" cy="78" r="4" fill="currentColor" />',
  '  <circle cx="275" cy="64" r="4" fill="currentColor" />',
  '  <circle cx="365" cy="38" r="4" fill="currentColor" />',
  '  <text x="95" y="88" fill="currentColor" text-anchor="middle" font-weight="600">400</text>',
  '  <text x="185" y="70" fill="currentColor" text-anchor="middle" font-weight="600">480</text>',
  '  <text x="275" y="56" fill="currentColor" text-anchor="middle" font-weight="600">540</text>',
  '  <text x="365" y="30" fill="currentColor" text-anchor="middle" font-weight="600">660</text>',
  '  <text x="95" y="138" fill="currentColor" text-anchor="middle">FY22</text>',
  '  <text x="185" y="138" fill="currentColor" text-anchor="middle">FY23</text>',
  '  <text x="275" y="138" fill="currentColor" text-anchor="middle">FY24</text>',
  '  <text x="365" y="138" fill="currentColor" text-anchor="middle">FY25</text>',
  '  <text x="242" y="13" fill="currentColor" text-anchor="middle" font-weight="600">Digital Deposit Growth (₹ Crore)</text>',
  "</svg>",
  "```",
].join("\n")

const SEATING_MERMAID = [
  "```mermaid",
  "flowchart LR",
  '  F4["Floor 4 · Priya"] --- F3["Floor 3 · Karan"]',
  '  F3 --- F2["Floor 2 · Meera"]',
  '  F2 --- F1["Floor 1 · Rohan"]',
  "```",
].join("\n")

function assertDevEnvironment() {
  const dbUrl = process.env.DATABASE_URL ?? ""
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
  if (
    !dbUrl.includes(DEV_PROJECT_REF) ||
    !supabaseUrl.includes(DEV_PROJECT_REF)
  ) {
    throw new Error(
      `SAFETY ABORT: DATABASE_URL and NEXT_PUBLIC_SUPABASE_URL must target dev project "${DEV_PROJECT_REF}".`
    )
  }
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

/** IST date offset from today at a specific hour/minute (UTC-shifted). */
function daysAgoAtIst(daysAgo: number, hourIst = 10, minuteIst = 0): Date {
  const now = new Date()
  const istNowMs = now.getTime() + 5.5 * 3600 * 1000
  const istDate = new Date(istNowMs)
  const y = istDate.getUTCFullYear()
  const m = istDate.getUTCMonth()
  const d = istDate.getUTCDate() - daysAgo
  const targetIstMs = Date.UTC(y, m, d, hourIst, minuteIst, 0, 0)
  return new Date(targetIstMs - 5.5 * 3600 * 1000)
}

function dateOnlyOffsetDays(daysFromToday: number): Date {
  const now = new Date()
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysFromToday)
  )
}

type TopicSpec = {
  key: string
  title: string
  isImportant: boolean
  learned: boolean
  rev: number
  prac: number
  test: number
  proficiency: number
}

type ChapterSpec = {
  title: string
  isImportant: boolean
  topics: TopicSpec[]
}

type SubjectSpec = {
  key: string
  title: string
  canonicalCode: string
  discipline: string
  foundationLevel: FoundationLevel
  examLinks: Array<{ examKey: "ibps" | "sbi"; weightage: number; section: string }>
  chapters: ChapterSpec[]
}

const SUBJECT_SPECS: SubjectSpec[] = [
  {
    key: "quant",
    title: "Quantitative Aptitude",
    canonicalCode: "BANK-QUANT",
    discipline: "Mathematics",
    foundationLevel: FoundationLevel.MODERATE,
    examLinks: [
      { examKey: "ibps", weightage: 35, section: "Quantitative Aptitude" },
      { examKey: "sbi", weightage: 35, section: "Quantitative Aptitude" },
    ],
    chapters: [
      {
        title: "Data Interpretation",
        isImportant: true,
        topics: [
          { key: "bar-line-di", title: "Bar & Line Graphs", isImportant: true, learned: true, rev: 4, prac: 5, test: 2, proficiency: 84 },
          { key: "pie-table-di", title: "Pie Charts & Missing Tables", isImportant: true, learned: true, rev: 3, prac: 4, test: 1, proficiency: 76 },
          { key: "caselet-di", title: "Caselet DI Sets", isImportant: true, learned: true, rev: 2, prac: 2, test: 0, proficiency: 58 },
        ],
      },
      {
        title: "Arithmetic & Commercial Maths",
        isImportant: true,
        topics: [
          { key: "percentage-ratio", title: "Percentage, Ratio & Proportion", isImportant: true, learned: true, rev: 5, prac: 5, test: 2, proficiency: 91 },
          { key: "profit-loss", title: "Profit, Loss & Discount", isImportant: false, learned: true, rev: 3, prac: 3, test: 1, proficiency: 86 },
          { key: "si-ci", title: "Simple & Compound Interest", isImportant: true, learned: true, rev: 3, prac: 4, test: 1, proficiency: 74 },
          { key: "tsd-work", title: "Time, Speed, Distance & Work", isImportant: true, learned: true, rev: 2, prac: 3, test: 0, proficiency: 62 },
        ],
      },
      {
        title: "Quadratic Equations & Number Series",
        isImportant: false,
        topics: [
          { key: "quadratics", title: "Quadratic Inequalities", isImportant: false, learned: true, rev: 3, prac: 3, test: 1, proficiency: 90 },
          { key: "number-series", title: "Missing & Wrong Number Series", isImportant: false, learned: true, rev: 2, prac: 3, test: 1, proficiency: 79 },
          { key: "approximation", title: "Simplification & Approximation", isImportant: false, learned: true, rev: 3, prac: 3, test: 1, proficiency: 88 },
        ],
      },
      {
        title: "Probability & Mensuration",
        isImportant: false,
        topics: [
          { key: "pnc-prob", title: "Permutation, Combination & Probability", isImportant: true, learned: true, rev: 1, prac: 2, test: 0, proficiency: 49 },
          { key: "mensuration", title: "Mensuration (2D & 3D)", isImportant: false, learned: false, rev: 0, prac: 0, test: 0, proficiency: 0 },
        ],
      },
    ],
  },
  {
    key: "reasoning",
    title: "Reasoning Ability",
    canonicalCode: "BANK-REASONING",
    discipline: "Logic",
    foundationLevel: FoundationLevel.MODERATE,
    examLinks: [
      { examKey: "ibps", weightage: 35, section: "Reasoning Ability" },
      { examKey: "sbi", weightage: 35, section: "Reasoning Ability" },
    ],
    chapters: [
      {
        title: "Floor & Seating Puzzles",
        isImportant: true,
        topics: [
          { key: "floor-puzzles", title: "Floor & Flat Puzzles", isImportant: true, learned: true, rev: 4, prac: 5, test: 2, proficiency: 82 },
          { key: "circular-seating", title: "Circular & Linear Seating", isImportant: true, learned: true, rev: 3, prac: 4, test: 1, proficiency: 73 },
          { key: "scheduling-puzzles", title: "Month & Day Scheduling Puzzles", isImportant: true, learned: true, rev: 2, prac: 2, test: 0, proficiency: 60 },
        ],
      },
      {
        title: "Syllogisms & Inequalities",
        isImportant: true,
        topics: [
          { key: "syllogisms", title: "Syllogisms (Only a Few)", isImportant: true, learned: true, rev: 4, prac: 4, test: 1, proficiency: 80 },
          { key: "coded-ineq", title: "Coded Inequalities", isImportant: false, learned: true, rev: 3, prac: 3, test: 1, proficiency: 92 },
          { key: "coding-decoding", title: "Chinese & New-Pattern Coding", isImportant: false, learned: true, rev: 2, prac: 2, test: 0, proficiency: 68 },
        ],
      },
      {
        title: "Blood Relations & Direction Sense",
        isImportant: false,
        topics: [
          { key: "blood-relations", title: "Family Tree & Blood Relations", isImportant: false, learned: true, rev: 3, prac: 3, test: 1, proficiency: 85 },
          { key: "direction-sense", title: "Direction & Distance", isImportant: false, learned: true, rev: 2, prac: 2, test: 0, proficiency: 77 },
          { key: "order-ranking", title: "Order, Ranking & Alpha-Numeric", isImportant: false, learned: true, rev: 2, prac: 3, test: 1, proficiency: 81 },
        ],
      },
    ],
  },
  {
    key: "english",
    title: "English Language",
    canonicalCode: "BANK-ENG",
    discipline: "Language",
    foundationLevel: FoundationLevel.BEGINNER,
    examLinks: [
      { examKey: "ibps", weightage: 30, section: "English Language" },
      { examKey: "sbi", weightage: 30, section: "English Language" },
    ],
    chapters: [
      {
        title: "Reading Comprehension & Inference",
        isImportant: true,
        topics: [
          { key: "rc-inference", title: "Economy & Banking Passages", isImportant: true, learned: true, rev: 3, prac: 4, test: 1, proficiency: 74 },
          { key: "parajumbles", title: "Para-Jumbles & Connectors", isImportant: true, learned: true, rev: 2, prac: 2, test: 0, proficiency: 63 },
          { key: "cloze-test", title: "Cloze Test & Double Fillers", isImportant: false, learned: true, rev: 2, prac: 3, test: 0, proficiency: 71 },
        ],
      },
      {
        title: "Error Spotting & Grammar",
        isImportant: false,
        topics: [
          { key: "sva-tenses", title: "Subject-Verb Agreement & Tenses", isImportant: false, learned: true, rev: 3, prac: 3, test: 1, proficiency: 84 },
          { key: "phrase-replacement", title: "Phrase Replacement & Modifiers", isImportant: false, learned: true, rev: 2, prac: 2, test: 0, proficiency: 69 },
        ],
      },
    ],
  },
  {
    key: "ibps-ga",
    title: "General & Banking Awareness",
    canonicalCode: "IBPS-GA",
    discipline: "Banking",
    foundationLevel: FoundationLevel.BEGINNER,
    examLinks: [
      { examKey: "ibps", weightage: 40, section: "General Awareness" },
    ],
    chapters: [
      {
        title: "RBI Policy & Monetary Tools",
        isImportant: true,
        topics: [
          { key: "rbi-rates", title: "Repo, Reverse Repo, CRR & SLR", isImportant: true, learned: true, rev: 2, prac: 2, test: 0, proficiency: 65 },
          { key: "basel-norms", title: "Basel III & Capital Adequacy", isImportant: true, learned: false, rev: 0, prac: 0, test: 0, proficiency: 0 },
        ],
      },
    ],
  },
  {
    key: "sbi-ga",
    title: "SBI Banking & Economy Affairs",
    canonicalCode: "SBI-GA",
    discipline: "Banking",
    foundationLevel: FoundationLevel.BEGINNER,
    examLinks: [
      { examKey: "sbi", weightage: 40, section: "General Economy" },
    ],
    chapters: [
      {
        title: "Digital Banking & UPI Ecosystem",
        isImportant: true,
        topics: [
          { key: "upi-npci", title: "UPI, IMPS, NEFT & RTGS Limits", isImportant: true, learned: true, rev: 2, prac: 2, test: 0, proficiency: 66 },
          { key: "union-budget", title: "Union Budget & Fiscal Deficit", isImportant: true, learned: false, rev: 0, prac: 0, test: 0, proficiency: 0 },
        ],
      },
    ],
  },
]

type QuestionSpec = {
  key: string
  topicKey: string
  kind: QuestionKind
  stem: string
  difficulty: number
  options?: Array<{ key: string; content: string }>
  correctKeys?: string[]
  numericAnswer?: number
  explanation: string
  source: {
    isPyq: boolean
    exam: string
    year: number
    shift?: string
    marks: number
  }
  tags: string[]
  createdDaysAgo: number
}

const QUESTION_SPECS: QuestionSpec[] = [
  {
    key: "di-bar-growth",
    topicKey: "bar-line-di",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: [
      "The bar chart below shows quarterly home loan disbursements (in ₹ crore) by a public sector bank. Compute the percentage increase from **Q1** to **Q2**:",
      "",
      DI_BAR_CHART_SVG,
      "",
      "Use $\\text{Growth\\%} = \\frac{Q_2 - Q_1}{Q_1} \\times 100$.",
    ].join("\n"),
    difficulty: 3,
    options: [
      { key: "A", content: "$20\\%$" },
      { key: "B", content: "$25\\%$" },
      { key: "C", content: "$30\\%$" },
      { key: "D", content: "$22.5\\%$" },
    ],
    correctKeys: ["B"],
    explanation: [
      "Read $Q_1 = 240$ crore and $Q_2 = 300$ crore directly from the chart:",
      "",
      "$$\\text{Percentage Increase} = \\frac{300 - 240}{240} \\times 100 = \\frac{60}{240} \\times 100 = 25\\%$$",
      "",
      "Quick shortcut: $+60$ on a base of $240$ is $+\\frac{1}{4} = 25\\%$.",
    ].join("\n"),
    source: { isPyq: true, exam: "IBPS PO Prelims", year: 2024, shift: "Shift 1", marks: 1 },
    tags: ["data-interpretation", "high-yield", "ratio-shortcut"],
    createdDaysAgo: 0,
  },
  {
    key: "floor-mermaid",
    topicKey: "floor-puzzles",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: [
      "Four bank officers live on distinct floors of a 4-storey building arranged top-to-bottom as mapped below:",
      "",
      SEATING_MERMAID,
      "",
      "Who lives exactly **two floors above Meera**?",
    ].join("\n"),
    difficulty: 4,
    options: [
      { key: "A", content: "Priya" },
      { key: "B", content: "Karan" },
      { key: "C", content: "Rohan" },
      { key: "D", content: "Cannot be determined" },
    ],
    correctKeys: ["A"],
    explanation: "Meera occupies Floor 2. Moving two floors up reaches Floor $2 + 2 = 4$, where **Priya** resides.",
    source: { isPyq: true, exam: "SBI PO Prelims", year: 2024, shift: "Shift 2", marks: 1 },
    tags: ["seating-puzzle", "high-yield"],
    createdDaysAgo: 1,
  },
  {
    key: "di-line-cagr",
    topicKey: "bar-line-di",
    kind: QuestionKind.NUMERIC,
    stem: [
      "The line chart tracks a bank's digital deposits (in ₹ crore) from FY22 to FY25:",
      "",
      DI_LINE_CHART_SVG,
      "",
      "Find the overall percentage growth from **FY22** to **FY25**.",
    ].join("\n"),
    difficulty: 3,
    numericAnswer: 65,
    explanation: "$$\\frac{660 - 400}{400} \\times 100 = \\frac{260}{400} \\times 100 = 65\\%$$",
    source: { isPyq: true, exam: "SBI PO Mains", year: 2024, marks: 2 },
    tags: ["data-interpretation", "percentage"],
    createdDaysAgo: 2,
  },
  {
    key: "ci-half-yearly",
    topicKey: "si-ci",
    kind: QuestionKind.NUMERIC,
    stem: "Find the compound interest (in ₹) earned on ₹10,000 at $10\\%$ p.a. compounded half-yearly for $1$ year using $A = P\\left(1 + \\frac{r}{200}\\right)^{2t}$.",
    difficulty: 2,
    numericAnswer: 1025,
    explanation: "$$A = 10000 \\times (1.05)^2 = 11025 \\implies CI = 11025 - 10000 = ₹1,025$$",
    source: { isPyq: true, exam: "SBI PO Prelims", year: 2023, shift: "Shift 1", marks: 1 },
    tags: ["arithmetic", "compound-interest"],
    createdDaysAgo: 3,
  },
  {
    key: "quad-roots-sum",
    topicKey: "quadratics",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: "If $x^2 - 11x + 28 = 0$ and $y^2 - 9y + 20 = 0$, determine the relation between $x$ and $y$.",
    difficulty: 1,
    options: [
      { key: "A", content: "$x > y$" },
      { key: "B", content: "$x \\ge y$" },
      { key: "C", content: "$x < y$" },
      { key: "D", content: "No relation can be established" },
    ],
    correctKeys: ["D"],
    explanation: "Roots: $x \\in \\{4, 7\\}$ and $y \\in \\{4, 5\\}$. Since $4 < 5$ and $7 > 5$, no fixed inequality holds.",
    source: { isPyq: true, exam: "IBPS PO Prelims", year: 2023, shift: "Shift 2", marks: 1 },
    tags: ["quadratic", "speed-drill"],
    createdDaysAgo: 4,
  },
  {
    key: "di-ratio-msq",
    topicKey: "pie-table-di",
    kind: QuestionKind.MULTIPLE_CHOICE,
    stem: "From the quarterly loan chart ($Q_1=240, Q_2=300, Q_3=270, Q_4=360$), select **all** true statements:",
    difficulty: 4,
    options: [
      { key: "A", content: "Average quarterly disbursement is ₹292.5 crore" },
      { key: "B", content: "Q4 exceeds Q1 by exactly $40\\%$" },
      { key: "C", content: "Ratio $(Q_2 + Q_4) : (Q_1 + Q_3)$ simplifies to $22 : 17$" },
      { key: "D", content: "Total FY25 disbursement is ₹1,150 crore" },
    ],
    correctKeys: ["A", "C"],
    explanation: "Total $= 240+300+270+360 = 1170$ (avg $= 292.5$). Ratio $= 660:510 = 22:17$. Q4 exceeds Q1 by $50\\%$.",
    source: { isPyq: true, exam: "IBPS PO Mains", year: 2024, marks: 2 },
    tags: ["data-interpretation", "msq", "high-yield"],
    createdDaysAgo: 5,
  },
  {
    key: "syllogism-only-few",
    topicKey: "syllogisms",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: "**Statements:** Only a few *Bonds* are *Loans*. All *Loans* are *Assets*.\n**Conclusions:** I. Some *Bonds* are not *Loans*. II. All *Bonds* can be *Assets*.\nWhich conclusion(s) follow?",
    difficulty: 3,
    options: [
      { key: "A", content: "Only I follows" },
      { key: "B", content: "Only II follows" },
      { key: "C", content: "Both I and II follow" },
      { key: "D", content: "Neither follows" },
    ],
    correctKeys: ["C"],
    explanation: "'Only a few' implies both some are and some are not (I follows). Bonds outside Loans can still sit inside Assets (II follows).",
    source: { isPyq: true, exam: "IBPS PO Prelims", year: 2024, shift: "Shift 3", marks: 1 },
    tags: ["syllogism", "high-yield"],
    createdDaysAgo: 6,
  },
  {
    key: "ineq-tf",
    topicKey: "coded-ineq",
    kind: QuestionKind.TRUE_FALSE,
    stem: "Given $P > Q \\ge R = S < T$, the definite conclusion $P > S$ is **true**.",
    difficulty: 1,
    options: [
      { key: "T", content: "True" },
      { key: "F", content: "False" },
    ],
    correctKeys: ["T"],
    explanation: "Combining $P > Q \\ge R = S$ preserves the strict $>$ operator, so $P > S$ definitely holds.",
    source: { isPyq: false, exam: "Banking Practice Bank", year: 2026, marks: 1 },
    tags: ["inequalities", "speed-drill"],
    createdDaysAgo: 7,
  },
  {
    key: "profit-loss-markup",
    topicKey: "profit-loss",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: "A trader marks an article $40\\%$ above cost price and allows a $20\\%$ discount. What is the net profit percentage?",
    difficulty: 2,
    options: [
      { key: "A", content: "$10\\%$" },
      { key: "B", content: "$12\\%$" },
      { key: "C", content: "$15\\%$" },
      { key: "D", content: "$20\\%$" },
    ],
    correctKeys: ["B"],
    explanation: "Successive percentage formula: $40 - 20 - \\frac{40 \\times 20}{100} = 20 - 8 = 12\\%$.",
    source: { isPyq: true, exam: "IBPS Clerk Prelims", year: 2024, shift: "Shift 1", marks: 1 },
    tags: ["arithmetic", "profit-loss"],
    createdDaysAgo: 8,
  },
  {
    key: "prob-cards-nat",
    topicKey: "pnc-prob",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: "Two cards are drawn simultaneously from a standard 52-card deck. What is the probability that **both are spades**?",
    difficulty: 5,
    options: [
      { key: "A", content: "$\\frac{1}{17}$" },
      { key: "B", content: "$\\frac{1}{16}$" },
      { key: "C", content: "$\\frac{3}{52}$" },
      { key: "D", content: "$\\frac{13}{204}$" },
    ],
    correctKeys: ["A"],
    explanation: "$$P = \\frac{\\binom{13}{2}}{\\binom{52}{2}} = \\frac{13 \\times 12}{52 \\times 51} = \\frac{1}{17}$$",
    source: { isPyq: true, exam: "SBI PO Mains", year: 2023, marks: 2 },
    tags: ["probability", "rank-decider"],
    createdDaysAgo: 9,
  },
  {
    key: "number-series-wrong",
    topicKey: "number-series",
    kind: QuestionKind.NUMERIC,
    stem: "Find the next term in the series: $4, 9, 19, 39, 79, ?$",
    difficulty: 1,
    numericAnswer: 159,
    explanation: "Pattern: $a_{n+1} = 2a_n + 1$. So $2(79) + 1 = 159$.",
    source: { isPyq: true, exam: "SBI Clerk Prelims", year: 2024, marks: 1 },
    tags: ["number-series", "speed-drill"],
    createdDaysAgo: 10,
  },
  {
    key: "tsd-train-bridge",
    topicKey: "tsd-work",
    kind: QuestionKind.NUMERIC,
    stem: "A $180\\text{ m}$ train running at $54\\text{ km/h}$ crosses a platform in $24\\text{ s}$. Find the platform length (in metres).",
    difficulty: 2,
    numericAnswer: 180,
    explanation: "Speed $= 54 \\times \\frac{5}{18} = 15\\text{ m/s}$. Total distance $= 15 \\times 24 = 360\\text{ m}$. Platform $= 360 - 180 = 180\\text{ m}$.",
    source: { isPyq: true, exam: "IBPS PO Prelims", year: 2022, marks: 1 },
    tags: ["arithmetic", "tsd"],
    createdDaysAgo: 11,
  },
  {
    key: "ratio-mixture",
    topicKey: "percentage-ratio",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: "A $60\\text{ L}$ vessel contains milk and water in ratio $2:1$. How many litres of water must be added to make the ratio $1:2$?",
    difficulty: 2,
    options: [
      { key: "A", content: "$40\\text{ L}$" },
      { key: "B", content: "$50\\text{ L}$" },
      { key: "C", content: "$60\\text{ L}$" },
      { key: "D", content: "$30\\text{ L}$" },
    ],
    correctKeys: ["C"],
    explanation: "Milk $= 40\\text{ L}$, Water $= 20\\text{ L}$. For $1:2$, water needed $= 80\\text{ L}$, so add $80 - 20 = 60\\text{ L}$.",
    source: { isPyq: true, exam: "RRB PO Prelims", year: 2023, marks: 1 },
    tags: ["arithmetic", "ratio-shortcut"],
    createdDaysAgo: 12,
  },
  {
    key: "blood-rel-1",
    topicKey: "blood-relations",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: "Pointing to a photograph, Anita says, *'He is the only son of my mother's brother.'* How is the man related to Anita?",
    difficulty: 1,
    options: [
      { key: "A", content: "Brother" },
      { key: "B", content: "Cousin" },
      { key: "C", content: "Uncle" },
      { key: "D", content: "Nephew" },
    ],
    correctKeys: ["B"],
    explanation: "Mother's brother is maternal uncle; his only son is Anita's **cousin**.",
    source: { isPyq: false, exam: "Banking Practice Bank", year: 2026, marks: 1 },
    tags: ["blood-relations"],
    createdDaysAgo: 13,
  },
  {
    key: "dir-sense-1",
    topicKey: "direction-sense",
    kind: QuestionKind.NUMERIC,
    stem: "Rohan walks $6\\text{ km}$ north, turns right and walks $8\\text{ km}$. What is his shortest distance (in km) from the start?",
    difficulty: 1,
    numericAnswer: 10,
    explanation: "Pythagoras theorem: $\\sqrt{6^2 + 8^2} = \\sqrt{100} = 10\\text{ km}$.",
    source: { isPyq: false, exam: "Banking Practice Bank", year: 2026, marks: 1 },
    tags: ["direction-sense"],
    createdDaysAgo: 14,
  },
  {
    key: "eng-sva-1",
    topicKey: "sva-tenses",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: "Identify the grammatically correct sentence:",
    difficulty: 2,
    options: [
      { key: "A", content: "Neither the manager nor the clerks was present." },
      { key: "B", content: "Neither the manager nor the clerks were present." },
      { key: "C", content: "Either the team or its captain are travelling." },
      { key: "D", content: "Each of the branches have submitted the audit." },
    ],
    correctKeys: ["B"],
    explanation: "With *neither…nor*, the verb agrees with the nearest subject (*clerks* → **were**).",
    source: { isPyq: true, exam: "IBPS PO Prelims", year: 2023, marks: 1 },
    tags: ["grammar", "error-spotting"],
    createdDaysAgo: 15,
  },
  {
    key: "rbi-crr-1",
    topicKey: "rbi-rates",
    kind: QuestionKind.SINGLE_CHOICE,
    stem: "Which monetary tool requires scheduled commercial banks to park a fraction of NDTL as **cash** with the RBI?",
    difficulty: 1,
    options: [
      { key: "A", content: "SLR" },
      { key: "B", content: "CRR" },
      { key: "C", content: "Bank Rate" },
      { key: "D", content: "MSF" },
    ],
    correctKeys: ["B"],
    explanation: "**Cash Reserve Ratio (CRR)** mandates holding cash balances directly with the RBI (earning no interest).",
    source: { isPyq: true, exam: "IBPS PO Mains", year: 2023, marks: 1 },
    tags: ["banking-awareness", "rbi"],
    createdDaysAgo: 16,
  },
  {
    key: "upi-limit-1",
    topicKey: "upi-npci",
    kind: QuestionKind.TRUE_FALSE,
    stem: "NEFT operates on a **24×7×365** half-hourly batch settlement cycle in India.",
    difficulty: 1,
    options: [
      { key: "T", content: "True" },
      { key: "F", content: "False" },
    ],
    correctKeys: ["T"],
    explanation: "Since December 2019, RBI made NEFT available 24×7 across all days in half-hourly batches.",
    source: { isPyq: true, exam: "SBI PO Mains", year: 2024, marks: 1 },
    tags: ["digital-banking", "upi"],
    createdDaysAgo: 17,
  },
  // Extra 18 realistic Banking questions so Question Bank has 36 total
  ...Array.from({ length: 18 }, (_, i): QuestionSpec => {
    const idx = i + 1
    const templates: Array<Omit<QuestionSpec, "key" | "createdDaysAgo">> = [
      {
        topicKey: "approximation",
        kind: QuestionKind.NUMERIC,
        stem: `Estimate the value of $14.98 \\times ${10 + idx} + 24.99\\%$ of $400$.`,
        difficulty: 2,
        numericAnswer: 15 * (10 + idx) + 100,
        explanation: `Approximate $14.98 \\approx 15$ and $24.99\\% \\approx \\frac{1}{4}$. Thus $15 \\times ${10 + idx} + 100 = ${15 * (10 + idx) + 100}$.`,
        source: { isPyq: true, exam: "IBPS PO Prelims", year: 2023, shift: "Shift 1", marks: 1 },
        tags: ["approximation", "speed-drill"],
      },
      {
        topicKey: "caselet-di",
        kind: QuestionKind.SINGLE_CHOICE,
        stem: `In a branch of ${200 + idx * 10} customers, $60\\%$ hold savings accounts and $25\\%$ of those also hold fixed deposits. How many hold **both**?`,
        difficulty: 3,
        options: [
          { key: "A", content: String(Math.round((200 + idx * 10) * 0.15)) },
          { key: "B", content: String(Math.round((200 + idx * 10) * 0.2)) },
          { key: "C", content: String(Math.round((200 + idx * 10) * 0.25)) },
          { key: "D", content: String(Math.round((200 + idx * 10) * 0.3)) },
        ],
        correctKeys: ["A"],
        explanation: `Savings $\\cap$ FD $= 0.60 \\times 0.25 = 15\\%$ of total $= ${Math.round((200 + idx * 10) * 0.15)}$.`,
        source: { isPyq: true, exam: "SBI PO Prelims", year: 2023, marks: 1 },
        tags: ["caselet-di", "percentage"],
      },
      {
        topicKey: "circular-seating",
        kind: QuestionKind.SINGLE_CHOICE,
        stem: `In a circular table of 8 officers facing the centre, who sits opposite the officer at position ${idx % 4 + 1}?`,
        difficulty: 2,
        options: [
          { key: "A", content: `Position ${((idx % 4) + 5)}` },
          { key: "B", content: `Position ${((idx % 4) + 4)}` },
          { key: "C", content: `Position ${((idx % 4) + 3)}` },
          { key: "D", content: `Position ${((idx % 4) + 2)}` },
        ],
        correctKeys: ["A"],
        explanation: "On an 8-person circle, opposite seats differ by exactly $8/2 = 4$ positions.",
        source: { isPyq: false, exam: "Banking Practice Bank", year: 2026, marks: 1 },
        tags: ["seating-puzzle"],
      },
      {
        topicKey: "coding-decoding",
        kind: QuestionKind.SINGLE_CHOICE,
        stem: "If `'credit'` is coded as `'dsfeju'`, how is `'bank'` coded using the same shift rule?",
        difficulty: 1,
        options: [
          { key: "A", content: "`cbol`" },
          { key: "B", content: "`cblm`" },
          { key: "C", content: "`bcol`" },
          { key: "D", content: "`damj`" },
        ],
        correctKeys: ["A"],
        explanation: "Every letter shifts $+1$ forward in the alphabet: b→c, a→b, n→o, k→l → `cbol`.",
        source: { isPyq: false, exam: "IBPS Clerk Mock", year: 2026, marks: 1 },
        tags: ["coding-decoding"],
      },
      {
        topicKey: "rc-inference",
        kind: QuestionKind.SINGLE_CHOICE,
        stem: "When central banks raise the policy repo rate to curb inflation, the **most likely** short-term effect on commercial lending rates is:",
        difficulty: 3,
        options: [
          { key: "A", content: "Borrowing costs rise, moderating credit growth" },
          { key: "B", content: "Lending rates drop to zero immediately" },
          { key: "C", content: "Deposit rates fall below inflation permanently" },
          { key: "D", content: "No transmission occurs to external-benchmark loans" },
        ],
        correctKeys: ["A"],
        explanation: "Repo-linked loans (EBLR) reprice upward, increasing borrowing cost and cooling demand-side inflation.",
        source: { isPyq: true, exam: "IBPS PO Mains", year: 2024, marks: 1 },
        tags: ["reading-comprehension", "economy"],
      },
      {
        topicKey: "cloze-test",
        kind: QuestionKind.SINGLE_CHOICE,
        stem: "Choose the most contextually accurate word: *'Tighter KYC norms have significantly ____ fraudulent account openings.'*",
        difficulty: 2,
        options: [
          { key: "A", content: "curbed" },
          { key: "B", content: "amplified" },
          { key: "C", content: "ignored" },
          { key: "D", content: "postponed" },
        ],
        correctKeys: ["A"],
        explanation: "*Curbed* means restrained or reduced, fitting the intent of stricter KYC controls.",
        source: { isPyq: true, exam: "SBI PO Prelims", year: 2022, marks: 1 },
        tags: ["cloze-test", "vocabulary"],
      },
    ]
    const tpl = templates[i % templates.length]
    return {
      ...tpl,
      key: `bank-extra-${idx}`,
      createdDaysAgo: 18 + Math.floor(i / 2),
    }
  }),
]

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: { confirm: { type: "boolean" } },
    strict: true,
  })

  if (!values.confirm) {
    throw new Error("Refusing to seed without --confirm flag.")
  }

  assertDevEnvironment()

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const secretKey = process.env.SUPABASE_SECRET_KEY
  if (!secretKey) {
    throw new Error("SUPABASE_SECRET_KEY is required in .env.local to provision the demo auth user.")
  }

  const demoPassword =
    process.env.BANKING_DEMO_PASSWORD ||
    crypto.randomBytes(24).toString("base64url")

  console.log(`Target DEV project: ${DEV_PROJECT_REF}`)
  console.log(`Provisioning demo auth user: ${DEMO_EMAIL}`)

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
    perPage: 200,
  })
  if (listErr) throw listErr

  const existingAuth = listData.users.find(
    (u) => u.email?.toLowerCase() === DEMO_EMAIL.toLowerCase()
  )
  let userId: string
  if (existingAuth) {
    const { data: updated, error: updErr } = await admin.auth.admin.updateUserById(
      existingAuth.id,
      {
        password: demoPassword,
        email_confirm: true,
        user_metadata: { display_name: DEMO_DISPLAY_NAME },
      }
    )
    if (updErr) throw updErr
    userId = updated.user.id
    console.log(`Updated existing auth user: ${userId}`)
  } else {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: DEMO_EMAIL,
      password: demoPassword,
      email_confirm: true,
      user_metadata: { display_name: DEMO_DISPLAY_NAME },
    })
    if (createErr) throw createErr
    userId = created.user.id
    console.log(`Created new auth user: ${userId}`)
  }

  // Upsert Profile & Demo Workspace
  await prisma.profile.upsert({
    where: { id: userId },
    create: {
      id: userId,
      displayName: DEMO_DISPLAY_NAME,
      timezone: "Asia/Kolkata",
      locale: "en",
      onboardingCompletedAt: new Date(),
    },
    update: {
      displayName: DEMO_DISPLAY_NAME,
      timezone: "Asia/Kolkata",
      onboardingCompletedAt: new Date(),
    },
  })

  let workspace = await prisma.workspace.findUnique({
    where: { slug: DEMO_WORKSPACE_SLUG },
  })
  if (!workspace) {
    workspace = await prisma.workspace.create({
      data: {
        slug: DEMO_WORKSPACE_SLUG,
        name: DEMO_WORKSPACE_NAME,
        kind: WorkspaceKind.PERSONAL,
        createdById: userId,
        description:
          "Dev-only Indian Banking demo account (IBPS PO 2027 & SBI PO 2027 with shared subjects).",
      },
    })
  } else if (workspace.slug !== DEMO_WORKSPACE_SLUG) {
    throw new Error("Workspace slug guard tripped.")
  } else {
    workspace = await prisma.workspace.update({
      where: { id: workspace.id },
      data: { name: DEMO_WORKSPACE_NAME },
    })
  }

  const workspaceId = workspace.id

  await prisma.workspaceMember.upsert({
    where: { workspaceId_userId: { workspaceId, userId } },
    create: { workspaceId, userId, role: WorkspaceRole.OWNER },
    update: { role: WorkspaceRole.OWNER },
  })

  // Ensure latest published releases installed for core.exam-prep & core.mock-tests
  const toolDefs = await prisma.toolDefinition.findMany({
    where: { key: { in: ["core.exam-prep", "core.mock-tests"] } },
    include: {
      releases: {
        where: { status: ToolReleaseStatus.PUBLISHED },
        orderBy: { publishedAt: "desc" },
        take: 1,
      },
    },
  })

  const installByKey = new Map<string, string>()
  for (const def of toolDefs) {
    const latest = def.releases[0]
    if (!latest) throw new Error(`No published release found for ${def.key}`)
    const inst = await prisma.toolInstallation.upsert({
      where: {
        workspaceId_toolDefinitionId: {
          workspaceId,
          toolDefinitionId: def.id,
        },
      },
      create: {
        workspaceId,
        installedById: userId,
        toolDefinitionId: def.id,
        toolReleaseId: latest.id,
        status: ToolInstallationStatus.ACTIVE,
      },
      update: {
        toolReleaseId: latest.id,
        status: ToolInstallationStatus.ACTIVE,
        disabledAt: null,
      },
    })
    const manifest = latest.manifest as unknown as ToolManifest
    if (Array.isArray(manifest?.defaultGrants)) {
      await ensureToolDefaultGrants(
        prisma,
        workspaceId,
        inst.id,
        manifest.defaultGrants
      )
    }
    installByKey.set(def.key, inst.id)
  }

  const examPrepInstallId = installByKey.get("core.exam-prep")!
  const mockTestsInstallId = installByKey.get("core.mock-tests")!

  // Clean previous seeded data inside ONLY `banking-prep-demo` for deterministic idempotency
  console.log(`Resetting demo data inside workspace "${DEMO_WORKSPACE_SLUG}" (${workspaceId})...`)
  await prisma.$transaction(
    async (tx) => {
      await tx.progressEvidence.deleteMany({ where: { workspaceId } })
      await tx.topicProgress.deleteMany({ where: { workspaceId } })
      await tx.questionPracticeLog.deleteMany({ where: { workspaceId } })
      await tx.practiceSession.deleteMany({ where: { workspaceId } })
      await tx.attemptResponseOption.deleteMany({ where: { workspaceId } })
      await tx.attemptResponse.deleteMany({ where: { workspaceId } })
      await tx.assessmentGradingJob.deleteMany({ where: { attempt: { workspaceId } } })
      await tx.attempt.deleteMany({ where: { workspaceId } })
      await tx.assessmentVersionQuestion.deleteMany({ where: { version: { assessment: { workspaceId } } } })
      await tx.assessmentVersion.deleteMany({ where: { assessment: { workspaceId } } })
      await tx.assessmentQuestion.deleteMany({ where: { workspaceId } })
      await tx.assessment.deleteMany({ where: { workspaceId } })
      await tx.questionTarget.deleteMany({ where: { workspaceId } })
      await tx.questionSolutionOption.deleteMany({ where: { workspaceId } })
      await tx.questionSolution.deleteMany({ where: { workspaceId } })
      await tx.questionOption.deleteMany({ where: { workspaceId } })
      await tx.question.deleteMany({ where: { workspaceId } })
      await tx.scheduledTestChapter.deleteMany({ where: { workspaceId } })
      await tx.scheduledTest.deleteMany({ where: { workspaceId } })
      await tx.testRecordChapter.deleteMany({ where: { workspaceId } })
      await tx.testRecord.deleteMany({ where: { workspaceId } })
      await tx.examSubjectConfig.deleteMany({ where: { workspaceId } })
      await tx.blockRelation.deleteMany({ where: { workspaceId } })
      await tx.userBlockState.deleteMany({ where: { workspaceId } })
      await tx.blockTag.deleteMany({ where: { workspaceId } })
      await tx.tag.deleteMany({ where: { workspaceId } })
      await tx.examBlock.deleteMany({ where: { workspaceId } })
      await tx.subjectBlock.deleteMany({ where: { workspaceId } })
      await tx.chapterBlock.deleteMany({ where: { workspaceId } })
      await tx.topicBlock.deleteMany({ where: { workspaceId } })
      await tx.block.deleteMany({ where: { workspaceId } })
    },
    { timeout: 30_000 }
  )

  // Fetch block types & relation types
  const [examType, subjectType, chapterType, topicType, assessmentType] =
    await Promise.all([
      prisma.blockType.findUniqueOrThrow({ where: { key: "exam-prep.exam" } }),
      prisma.blockType.findUniqueOrThrow({ where: { key: "exam-prep.subject" } }),
      prisma.blockType.findUniqueOrThrow({ where: { key: "exam-prep.chapter" } }),
      prisma.blockType.findUniqueOrThrow({ where: { key: "exam-prep.topic" } }),
      prisma.blockType.findUniqueOrThrow({ where: { key: "mock-tests.assessment" } }),
    ])

  const [examHasSubjectRel, subjectHasChapterRel, chapterHasTopicRel] =
    await Promise.all([
      prisma.blockRelationType.findUniqueOrThrow({ where: { key: "exam-prep.exam-has-subject" } }),
      prisma.blockRelationType.findUniqueOrThrow({ where: { key: "exam-prep.subject-has-chapter" } }),
      prisma.blockRelationType.findUniqueOrThrow({ where: { key: "exam-prep.chapter-has-topic" } }),
    ])

  // 1. Create 2 Banking Exams
  const ibpsExam = await prisma.block.create({
    data: {
      workspaceId,
      blockTypeId: examType.id,
      createdById: userId,
      originToolInstallationId: examPrepInstallId,
      title: "IBPS PO 2027",
      slug: "ibps-po-2027",
      summary: "Institute of Banking Personnel Selection — Probationary Officer (Prelims + Mains)",
      status: BlockStatus.ACTIVE,
      visibility: BlockVisibility.PRIVATE,
      properties: { examCode: "IBPS-PO-2027", targetMarks: 72 },
      examDetails: {
        create: {
          workspaceId,
          examCode: "IBPS-PO-2027",
          conductingBody: "IBPS",
          targetMarks: 72,
          targetRank: 500,
          scheduleStatus: ExamScheduleStatus.EXPECTED,
          expectedStartDate: dateOnlyOffsetDays(173),
          durationMinutes: 60,
          totalMarks: 100,
          scoringRules: { correctMarks: 1, incorrectMarks: -0.25, unansweredMarks: 0 },
        },
      },
    },
  })

  const sbiExam = await prisma.block.create({
    data: {
      workspaceId,
      blockTypeId: examType.id,
      createdById: userId,
      originToolInstallationId: examPrepInstallId,
      title: "SBI PO 2027",
      slug: "sbi-po-2027",
      summary: "State Bank of India — Probationary Officer (Prelims + Mains)",
      status: BlockStatus.ACTIVE,
      visibility: BlockVisibility.PRIVATE,
      properties: { examCode: "SBI-PO-2027", targetMarks: 75 },
      examDetails: {
        create: {
          workspaceId,
          examCode: "SBI-PO-2027",
          conductingBody: "SBI",
          targetMarks: 75,
          targetRank: 300,
          scheduleStatus: ExamScheduleStatus.EXPECTED,
          expectedStartDate: dateOnlyOffsetDays(226),
          durationMinutes: 60,
          totalMarks: 100,
          scoringRules: { correctMarks: 1, incorrectMarks: -0.25, unansweredMarks: 0 },
        },
      },
    },
  })

  const examIdByKey = { ibps: ibpsExam.id, sbi: sbiExam.id }
  const subjectIdByKey = new Map<string, string>()
  const chapterIdByTitle = new Map<string, string>()
  const topicIdByKey = new Map<string, { id: string; title: string; subjectId: string }>()
  const evidenceRows: Prisma.ProgressEvidenceCreateManyInput[] = []

  // 2. Create Shared & Exam-Specific Subjects, Chapters & Topics
  for (const subjSpec of SUBJECT_SPECS) {
    const subjBlock = await prisma.block.create({
      data: {
        workspaceId,
        blockTypeId: subjectType.id,
        createdById: userId,
        originToolInstallationId: examPrepInstallId,
        title: subjSpec.title,
        slug: slugify(subjSpec.title),
        status: BlockStatus.ACTIVE,
        visibility: BlockVisibility.PRIVATE,
        properties: {
          revisionTarget: 3,
          practiceTarget: 3,
          highYieldRevisionTarget: 5,
          highYieldPracticeTarget: 5,
          chapterTestTarget: 1,
          subjectTestTarget: 1,
        },
        subjectDetails: {
          create: {
            workspaceId,
            canonicalCode: subjSpec.canonicalCode,
            discipline: subjSpec.discipline,
            foundationLevel: subjSpec.foundationLevel,
          },
        },
      },
    })
    subjectIdByKey.set(subjSpec.key, subjBlock.id)

    for (const [linkPos, link] of subjSpec.examLinks.entries()) {
      const rel = await prisma.blockRelation.create({
        data: {
          workspaceId,
          relationTypeId: examHasSubjectRel.id,
          fromBlockId: examIdByKey[link.examKey],
          toBlockId: subjBlock.id,
          position: linkPos,
        },
      })
      await prisma.examSubjectConfig.create({
        data: {
          relationId: rel.id,
          workspaceId,
          section: link.section,
          weightage: link.weightage,
          isRequired: true,
        },
      })
    }

    for (const [cIdx, chapSpec] of subjSpec.chapters.entries()) {
      const chapBlock = await prisma.block.create({
        data: {
          workspaceId,
          blockTypeId: chapterType.id,
          createdById: userId,
          originToolInstallationId: examPrepInstallId,
          title: chapSpec.title,
          slug: slugify(`${subjSpec.key}-${chapSpec.title}`),
          status: BlockStatus.ACTIVE,
          visibility: BlockVisibility.PRIVATE,
          properties: { important: chapSpec.isImportant },
          chapterDetails: {
            create: { workspaceId, isImportant: chapSpec.isImportant },
          },
        },
      })
      chapterIdByTitle.set(chapSpec.title, chapBlock.id)

      await prisma.blockRelation.create({
        data: {
          workspaceId,
          relationTypeId: subjectHasChapterRel.id,
          fromBlockId: subjBlock.id,
          toBlockId: chapBlock.id,
          position: cIdx,
        },
      })

      for (const [tIdx, tSpec] of chapSpec.topics.entries()) {
        const topicBlock = await prisma.block.create({
          data: {
            workspaceId,
            blockTypeId: topicType.id,
            createdById: userId,
            originToolInstallationId: examPrepInstallId,
            title: tSpec.title,
            slug: slugify(`${subjSpec.key}-${tSpec.key}`),
            status: BlockStatus.ACTIVE,
            visibility: BlockVisibility.PRIVATE,
            properties: {
              important: tSpec.isImportant,
              learningStatus: tSpec.learned,
              revisionCount: tSpec.rev,
              practiceCount: tSpec.prac,
              testCount: tSpec.test,
            },
            topicDetails: {
              create: { workspaceId, isImportant: tSpec.isImportant },
            },
          },
        })
        topicIdByKey.set(tSpec.key, {
          id: topicBlock.id,
          title: tSpec.title,
          subjectId: subjBlock.id,
        })

        await prisma.blockRelation.create({
          data: {
            workspaceId,
            relationTypeId: chapterHasTopicRel.id,
            fromBlockId: chapBlock.id,
            toBlockId: topicBlock.id,
            position: tIdx,
          },
        })

        if (tSpec.learned) {
          await prisma.userBlockState.create({
            data: {
              workspaceId,
              userId,
              blockId: topicBlock.id,
              status:
                tSpec.proficiency >= 85
                  ? UserBlockStatus.COMPLETED
                  : UserBlockStatus.ACTIVE,
              progressPercent: tSpec.proficiency,
              lastActivityAt: daysAgoAtIst(Math.min(tIdx, 6), 11, 30),
              properties: {
                learningStatus: tSpec.learned,
                revisionCount: tSpec.rev,
                practiceCount: tSpec.prac,
                testCount: tSpec.test,
              },
            },
          })
          await prisma.topicProgress.create({
            data: {
              workspaceId,
              userId,
              blockId: topicBlock.id,
              proficiency: tSpec.proficiency,
              confidence: Math.min(95, tSpec.proficiency + 4),
              evidenceCount: Math.max(1, tSpec.rev + tSpec.prac),
              lastPracticedAt: daysAgoAtIst(Math.min(tIdx, 6), 11, 30),
            },
          })
        }
      }
    }
  }

  // Update exam UserBlockState
  await prisma.userBlockState.createMany({
    data: [
      {
        workspaceId,
        userId,
        blockId: ibpsExam.id,
        status: UserBlockStatus.ACTIVE,
        progressPercent: 64,
        lastActivityAt: daysAgoAtIst(0, 12, 15),
      },
      {
        workspaceId,
        userId,
        blockId: sbiExam.id,
        status: UserBlockStatus.ACTIVE,
        progressPercent: 58,
        lastActivityAt: daysAgoAtIst(0, 12, 15),
      },
    ],
  })

  // 3. Seed Study Timeline Evidence across past 21 days (9-day active streak ending today!)
  const activeDays = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 13, 14, 15, 17, 18, 20]
  const topicKeysArr = [...topicIdByKey.keys()].filter((k) =>
    ["bar-line-di", "percentage-ratio", "si-ci", "floor-puzzles", "syllogisms", "circular-seating", "rc-inference", "rbi-rates", "upi-npci", "quadratics"].includes(k)
  )

  for (const d of activeDays) {
    if (d === 0) {
      // 4 crisp events today covering all 4 stages
      evidenceRows.push(
        {
          workspaceId,
          userId,
          blockId: topicIdByKey.get("bar-line-di")!.id,
          sourceType: EvidenceSourceType.STUDY_ACTIVITY,
          evidenceKey: "exam-prep.practice",
          numericValue: 1,
          properties: { delta: 1, note: "Bar & Line DI drill" },
          occurredAt: daysAgoAtIst(0, 13, 20),
        },
        {
          workspaceId,
          userId,
          blockId: topicIdByKey.get("si-ci")!.id,
          sourceType: EvidenceSourceType.STUDY_ACTIVITY,
          evidenceKey: "exam-prep.revision",
          numericValue: 1,
          properties: { delta: 1, note: "Half-yearly compounding revision" },
          occurredAt: daysAgoAtIst(0, 11, 45),
        },
        {
          workspaceId,
          userId,
          blockId: topicIdByKey.get("floor-puzzles")!.id,
          sourceType: EvidenceSourceType.STUDY_ACTIVITY,
          evidenceKey: "exam-prep.test",
          numericValue: 1,
          properties: { delta: 1, note: "Floor & Seating timed set" },
          occurredAt: daysAgoAtIst(0, 10, 10),
        },
        {
          workspaceId,
          userId,
          blockId: topicIdByKey.get("syllogisms")!.id,
          sourceType: EvidenceSourceType.STUDY_ACTIVITY,
          evidenceKey: "exam-prep.learning",
          numericValue: 1,
          properties: { learned: true, note: "Only a few edge cases" },
          occurredAt: daysAgoAtIst(0, 8, 55),
        }
      )
    } else {
      const countForDay = (d % 3) + 1
      for (let j = 0; j < countForDay; j++) {
        const tk = topicKeysArr[(d + j) % topicKeysArr.length]
        const keys = ["exam-prep.practice", "exam-prep.revision", "exam-prep.learning", "exam-prep.test"]
        const eKey = keys[(d + j) % keys.length]
        evidenceRows.push({
          workspaceId,
          userId,
          blockId: topicIdByKey.get(tk)!.id,
          sourceType: EvidenceSourceType.STUDY_ACTIVITY,
          evidenceKey: eKey,
          numericValue: 1,
          properties: { delta: 1 },
          occurredAt: daysAgoAtIst(d, 9 + j * 2, 15 + j * 10),
        })
      }
    }
  }
  await prisma.progressEvidence.createMany({ data: evidenceRows })

  // 4. Scheduled Tests & Test Records
  await prisma.scheduledTest.createMany({
    data: [
      {
        workspaceId,
        installationId: examPrepInstallId,
        userId,
        examId: ibpsExam.id,
        subjectId: subjectIdByKey.get("quant")!,
        title: "IBPS PO 2027 — Data Interpretation Sectional",
        scope: ScheduledTestScope.SUBJECT,
        status: ScheduledTestStatus.SCHEDULED,
        scheduledFor: dateOnlyOffsetDays(4),
        durationMinutes: 20,
        totalMarks: 35,
        notes: "Bar, Line & Caselet DI sets under Prelims time limit",
      },
      {
        workspaceId,
        installationId: examPrepInstallId,
        userId,
        examId: sbiExam.id,
        subjectId: subjectIdByKey.get("reasoning")!,
        title: "SBI PO 2027 — Seating & Puzzles Sprint",
        scope: ScheduledTestScope.SUBJECT,
        status: ScheduledTestStatus.PLANNED,
        scheduledFor: dateOnlyOffsetDays(9),
        durationMinutes: 20,
        totalMarks: 35,
        notes: "Focus on floor/flat + variable scheduling puzzles",
      },
    ],
  })

  await prisma.testRecord.createMany({
    data: [
      {
        workspaceId,
        userId,
        examId: ibpsExam.id,
        subjectId: subjectIdByKey.get("quant")!,
        title: "Arithmetic & Ratio Baseline Drill",
        marksObtained: 24.5,
        totalMarks: 35,
        attemptedAt: daysAgoAtIst(6, 17, 0),
        summary: "Strong on percentages; speed dip in TSD.",
      },
      {
        workspaceId,
        userId,
        examId: sbiExam.id,
        subjectId: subjectIdByKey.get("reasoning")!,
        title: "Syllogisms & Inequalities Drill",
        marksObtained: 28,
        totalMarks: 35,
        attemptedAt: daysAgoAtIst(3, 18, 0),
        summary: "Only-a-few edge cases improving steadily.",
      },
    ],
  })

  // 5. Rich Question Bank (36 questions)
  const questionByKey = new Map<
    string,
    { id: string; optionIdByKey: Map<string, string>; kind: QuestionKind }
  >()

  for (const spec of QUESTION_SPECS) {
    const createdAt = daysAgoAtIst(spec.createdDaysAgo, 14, 0)
    const q = await prisma.question.create({
      data: {
        workspaceId,
        authoredById: userId,
        kind: spec.kind,
        status: ContentStatus.PUBLISHED,
        stem: spec.stem,
        difficulty: spec.difficulty,
        metadata: {
          source: spec.source,
          tags: spec.tags,
        } as Prisma.InputJsonValue,
        createdAt,
        updatedAt: createdAt,
        publishedAt: createdAt,
      },
      select: { id: true },
    })

    const optionIdByKey = new Map<string, string>()
    if (spec.options?.length) {
      for (const [pos, opt] of spec.options.entries()) {
        const createdOpt = await prisma.questionOption.create({
          data: {
            workspaceId,
            questionId: q.id,
            key: opt.key,
            content: opt.content,
            position: pos,
          },
          select: { id: true },
        })
        optionIdByKey.set(opt.key, createdOpt.id)
      }
    }

    await prisma.questionSolution.create({
      data: {
        questionId: q.id,
        workspaceId,
        explanation: spec.explanation,
        numericAnswer:
          spec.numericAnswer !== undefined ? spec.numericAnswer : null,
        gradingConfig: {},
      },
    })

    if (spec.correctKeys?.length) {
      await prisma.questionSolutionOption.createMany({
        data: spec.correctKeys.map((ck) => ({
          workspaceId,
          questionId: q.id,
          questionOptionId: optionIdByKey.get(ck)!,
        })),
      })
    }

    const target = topicIdByKey.get(spec.topicKey)
    if (target) {
      await prisma.questionTarget.create({
        data: {
          workspaceId,
          questionId: q.id,
          blockId: target.id,
          weight: 1,
          isPrimary: true,
        },
      })
    }

    questionByKey.set(spec.key, { id: q.id, optionIdByKey, kind: spec.kind })
  }

  // 6. Practice Room (3 Active Ready + 7 Completed Sessions + Logs)
  const qId = (k: string) => questionByKey.get(k)!.id

  // Active Session 1 (Agent) — hero Practice Runner screenshot!
  const activeSession1 = await prisma.practiceSession.create({
    data: {
      workspaceId,
      userId,
      title: "Daily Mixed Quant & DI Drill",
      note: "Auto-queued from IBPS PO & SBI PO weak spots — DI ratio shortcuts and half-yearly compounding.",
      source: PracticeSessionSource.AGENT,
      status: PracticeSessionStatus.ACTIVE,
      questionIds: [
        qId("quad-roots-sum"),
        qId("di-bar-growth"),
        qId("ci-half-yearly"),
        qId("floor-mermaid"),
        qId("syllogism-only-few"),
        qId("profit-loss-markup"),
      ],
      filters: { difficulty: [2, 3, 4], pyq: "only" },
      createdAt: daysAgoAtIst(0, 8, 0),
    },
  })

  // Prior history on di-bar-growth so Past history reads 3/4 · 75%
  const historicalDiLogs: Prisma.QuestionPracticeLogCreateManyInput[] = [
    { workspaceId, userId, questionId: qId("di-bar-growth"), isCorrect: false, timeSpentSeconds: 92, answerPayload: { selectedKeys: ["C"] }, occurredAt: daysAgoAtIst(14, 15, 0) },
    { workspaceId, userId, questionId: qId("di-bar-growth"), isCorrect: true, timeSpentSeconds: 61, answerPayload: { selectedKeys: ["B"] }, occurredAt: daysAgoAtIst(9, 15, 0) },
    { workspaceId, userId, questionId: qId("di-bar-growth"), isCorrect: true, timeSpentSeconds: 53, answerPayload: { selectedKeys: ["B"] }, occurredAt: daysAgoAtIst(4, 15, 0) },
  ]

  await prisma.questionPracticeLog.createMany({
    data: [
      ...historicalDiLogs,
      { workspaceId, userId, questionId: qId("quad-roots-sum"), sessionId: activeSession1.id, isCorrect: true, timeSpentSeconds: 34, answerPayload: { selectedKeys: ["D"] }, occurredAt: daysAgoAtIst(0, 12, 40) },
      { workspaceId, userId, questionId: qId("di-bar-growth"), sessionId: activeSession1.id, isCorrect: true, timeSpentSeconds: 48, answerPayload: { selectedKeys: ["B"] }, occurredAt: daysAgoAtIst(0, 12, 42) },
      { workspaceId, userId, questionId: qId("ci-half-yearly"), sessionId: activeSession1.id, isCorrect: false, timeSpentSeconds: 74, answerPayload: { selectedKeys: [], answerText: "1000" }, occurredAt: daysAgoAtIst(0, 12, 45) },
    ],
  })

  await prisma.practiceSession.createMany({
    data: [
      {
        workspaceId,
        userId,
        title: "High-Yield Seating & Syllogisms Set",
        note: "Queued for Reasoning accuracy under 90s per puzzle.",
        source: PracticeSessionSource.AGENT,
        status: PracticeSessionStatus.ACTIVE,
        questionIds: [
          qId("floor-mermaid"),
          qId("syllogism-only-few"),
          qId("ineq-tf"),
          qId("blood-rel-1"),
          qId("dir-sense-1"),
        ],
        filters: { pyq: "all" },
        createdAt: daysAgoAtIst(1, 9, 0),
      },
      {
        workspaceId,
        userId,
        title: "Compound Interest & Ratio Revision",
        note: "Quick afternoon formula check across shared Quant topics.",
        source: PracticeSessionSource.USER,
        status: PracticeSessionStatus.ACTIVE,
        questionIds: [
          qId("ci-half-yearly"),
          qId("ratio-mixture"),
          qId("profit-loss-markup"),
          qId("tsd-train-bridge"),
        ],
        filters: { difficulty: [2, 3] },
        createdAt: daysAgoAtIst(2, 16, 0),
      },
    ],
  })

  // 7 Completed Practice Sessions
  const completedConfigs = [
    { daysAgo: 1, title: "DI Bar & Line Charts Sprint", source: PracticeSessionSource.AGENT, keys: ["di-bar-growth", "di-line-cagr", "di-ratio-msq", "ratio-mixture"], results: [true, true, true, false] },
    { daysAgo: 3, title: "Reasoning Speed Warm-up", source: PracticeSessionSource.USER, keys: ["ineq-tf", "blood-rel-1", "dir-sense-1", "syllogism-only-few"], results: [true, true, true, true] },
    { daysAgo: 5, title: "Arithmetic PYQ Drill (2022–24)", source: PracticeSessionSource.AGENT, keys: ["profit-loss-markup", "ci-half-yearly", "tsd-train-bridge", "ratio-mixture"], results: [true, false, true, false] },
    { daysAgo: 8, title: "Quadratic & Series Check", source: PracticeSessionSource.USER, keys: ["quad-roots-sum", "number-series-wrong", "bank-extra-1"], results: [true, true, true] },
    { daysAgo: 11, title: "Mains Probability & MSQ Set", source: PracticeSessionSource.AGENT, keys: ["prob-cards-nat", "di-ratio-msq", "ci-half-yearly"], results: [false, true, false] },
    { daysAgo: 14, title: "English Grammar & Banking GA", source: PracticeSessionSource.USER, keys: ["eng-sva-1", "rbi-crr-1", "upi-limit-1"], results: [true, true, true] },
    { daysAgo: 17, title: "Weekend Mixed Revision", source: PracticeSessionSource.AGENT, keys: ["di-bar-growth", "floor-mermaid", "eng-sva-1", "rbi-crr-1"], results: [true, false, true, true] },
  ]

  for (const cfg of completedConfigs) {
    const sess = await prisma.practiceSession.create({
      data: {
        workspaceId,
        userId,
        title: cfg.title,
        note: "Completed practice drill linked to Banking syllabus topics.",
        source: cfg.source,
        status: PracticeSessionStatus.COMPLETED,
        questionIds: cfg.keys.map(qId),
        filters: {},
        createdAt: daysAgoAtIst(cfg.daysAgo, 10, 0),
        completedAt: daysAgoAtIst(cfg.daysAgo, 10, 18),
      },
    })
    await prisma.questionPracticeLog.createMany({
      data: cfg.keys.map((k, idx) => ({
        workspaceId,
        userId,
        questionId: qId(k),
        sessionId: sess.id,
        isCorrect: cfg.results[idx],
        timeSpentSeconds: 38 + idx * 14,
        answerPayload: { selectedKeys: [] },
        occurredAt: daysAgoAtIst(cfg.daysAgo, 10, 4 + idx * 3),
      })),
    })
  }

  // 7. Published CBT Mock Tests + 3 Evaluated Attempts (Attempt Mastery Matrix!)
  const miniMockQuestions: Array<{ key: string; section: string; marks: number; negative: number }> = [
    { key: "di-bar-growth", section: "Quantitative Aptitude", marks: 1, negative: 0.25 },
    { key: "quad-roots-sum", section: "Quantitative Aptitude", marks: 1, negative: 0.25 },
    { key: "ci-half-yearly", section: "Quantitative Aptitude", marks: 2, negative: 0 },
    { key: "profit-loss-markup", section: "Quantitative Aptitude", marks: 1, negative: 0.25 },
    { key: "prob-cards-nat", section: "Quantitative Aptitude", marks: 2, negative: 0.5 },
    { key: "floor-mermaid", section: "Reasoning Ability", marks: 1, negative: 0.25 },
    { key: "syllogism-only-few", section: "Reasoning Ability", marks: 1, negative: 0.25 },
    { key: "ineq-tf", section: "Reasoning Ability", marks: 1, negative: 0 },
    { key: "di-ratio-msq", section: "Reasoning Ability", marks: 2, negative: 0 },
    { key: "blood-rel-1", section: "Reasoning Ability", marks: 1, negative: 0.25 },
  ]
  const totalMarks = miniMockQuestions.reduce((sum, item) => sum + item.marks, 0)

  const miniMock = await prisma.block.create({
    data: {
      workspaceId,
      blockTypeId: assessmentType.id,
      createdById: userId,
      originToolInstallationId: mockTestsInstallId,
      title: "IBPS PO Prelims — Quant & Reasoning Mini Mock",
      slug: "ibps-po-mini-mock",
      summary: "10-question mixed Prelims mock with MCQ, MSQ, True/False & NAT.",
      status: BlockStatus.ACTIVE,
      visibility: BlockVisibility.PRIVATE,
      properties: { passingBenchmark: 40, distinctionBenchmark: 75 },
      assessmentDetails: {
        create: {
          workspaceId,
          examBlockId: ibpsExam.id,
          status: AssessmentStatus.PUBLISHED,
          durationMinutes: 20,
          totalMarks,
          instructions: "Standard IBPS marking applies. Virtual calculator is enabled for this practice paper.",
          blueprint: {
            calculatorAllowed: true,
            shuffleQuestions: false,
            sections: [
              { id: "Quantitative Aptitude", title: "Quantitative Aptitude" },
              { id: "Reasoning Ability", title: "Reasoning Ability" },
            ],
          },
          publishedAt: daysAgoAtIst(16, 9, 0),
        },
      },
    },
  })

  await prisma.assessmentQuestion.createMany({
    data: miniMockQuestions.map((item, pos) => ({
      workspaceId,
      assessmentId: miniMock.id,
      questionId: qId(item.key),
      section: item.section,
      position: pos + 1,
      marks: item.marks,
      negativeMarks: item.negative,
      isRequired: true,
    })),
  })

  const miniMockVersionId = await prisma.$transaction((tx) =>
    publishAssessmentVersion(tx, workspaceId, miniMock.id, 1, {
      resultReleaseAt: null,
      revealSolutions: true,
    })
  )

  // Also seed 1 untaken Ready mock so Workspace Home `Up next` shows a New Mock
  const sbiMock = await prisma.block.create({
    data: {
      workspaceId,
      blockTypeId: assessmentType.id,
      createdById: userId,
      originToolInstallationId: mockTestsInstallId,
      title: "SBI PO Prelims — Speed Test #1",
      slug: "sbi-po-speed-test-1",
      summary: "Timed 8-question speed drill across Quant & Reasoning.",
      status: BlockStatus.ACTIVE,
      visibility: BlockVisibility.PRIVATE,
      properties: { passingBenchmark: 40, distinctionBenchmark: 75 },
      assessmentDetails: {
        create: {
          workspaceId,
          examBlockId: sbiExam.id,
          status: AssessmentStatus.PUBLISHED,
          durationMinutes: 15,
          totalMarks: 8,
          instructions: "Attempt all questions quickly and accurately.",
          blueprint: {
            calculatorAllowed: true,
            shuffleQuestions: false,
            sections: [{ id: "Quantitative Aptitude", title: "Quantitative Aptitude" }],
          },
          publishedAt: daysAgoAtIst(1, 9, 0),
        },
      },
    },
  })
  await prisma.assessmentQuestion.createMany({
    data: ["di-bar-growth", "quad-roots-sum", "profit-loss-markup", "tsd-train-bridge", "ratio-mixture", "syllogism-only-few", "ineq-tf", "blood-rel-1"].map(
      (k, idx) => ({
        workspaceId,
        assessmentId: sbiMock.id,
        questionId: qId(k),
        section: "Quantitative Aptitude",
        position: idx + 1,
        marks: 1,
        negativeMarks: 0.25,
        isRequired: true,
      })
    ),
  })
  await prisma.$transaction((tx) =>
    publishAssessmentVersion(tx, workspaceId, sbiMock.id, 1, {
      resultReleaseAt: null,
      revealSolutions: true,
    })
  )

  // Seed 3 Evaluated Attempts on `miniMock` showcasing Flawless, Remediated, Regression & Persistent gap
  type RespSpec = {
    key: string
    selectedKeys: string[]
    answerText: string | null
    isCorrect: boolean | null
    awarded: number
    secs: number
  }
  const takes: Array<{ daysAgo: number; totalSecs: number; responses: RespSpec[] }> = [
    {
      daysAgo: 14,
      totalSecs: 1140,
      responses: [
        { key: "di-bar-growth", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 64 }, // Flawless
        { key: "quad-roots-sum", selectedKeys: ["A"], answerText: null, isCorrect: false, awarded: -0.25, secs: 78 }, // Remediated
        { key: "ci-half-yearly", selectedKeys: [], answerText: "1000", isCorrect: false, awarded: 0, secs: 140 }, // Remediated
        { key: "profit-loss-markup", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 52 }, // Flawless
        { key: "prob-cards-nat", selectedKeys: ["B"], answerText: null, isCorrect: false, awarded: -0.5, secs: 112 }, // Persistent gap
        { key: "floor-mermaid", selectedKeys: [], answerText: null, isCorrect: null, awarded: 0, secs: 22 }, // Skipped -> Remediated
        { key: "syllogism-only-few", selectedKeys: ["C"], answerText: null, isCorrect: true, awarded: 1, secs: 58 }, // Flawless
        { key: "ineq-tf", selectedKeys: ["T"], answerText: null, isCorrect: true, awarded: 1, secs: 24 }, // Flawless
        { key: "di-ratio-msq", selectedKeys: ["A", "C"], answerText: null, isCorrect: true, awarded: 2, secs: 128 }, // Regression
        { key: "blood-rel-1", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 45 }, // Flawless
      ],
    },
    {
      daysAgo: 7,
      totalSecs: 1020,
      responses: [
        { key: "di-bar-growth", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 51 },
        { key: "quad-roots-sum", selectedKeys: ["D"], answerText: null, isCorrect: true, awarded: 1, secs: 46 },
        { key: "ci-half-yearly", selectedKeys: [], answerText: "1050", isCorrect: false, awarded: 0, secs: 108 },
        { key: "profit-loss-markup", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 44 },
        { key: "prob-cards-nat", selectedKeys: ["C"], answerText: null, isCorrect: false, awarded: -0.5, secs: 98 },
        { key: "floor-mermaid", selectedKeys: ["A"], answerText: null, isCorrect: true, awarded: 1, secs: 65 },
        { key: "syllogism-only-few", selectedKeys: ["C"], answerText: null, isCorrect: true, awarded: 1, secs: 48 },
        { key: "ineq-tf", selectedKeys: ["T"], answerText: null, isCorrect: true, awarded: 1, secs: 19 },
        { key: "di-ratio-msq", selectedKeys: ["A", "C"], answerText: null, isCorrect: true, awarded: 2, secs: 110 },
        { key: "blood-rel-1", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 38 },
      ],
    },
    {
      daysAgo: 2,
      totalSecs: 880,
      responses: [
        { key: "di-bar-growth", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 39 },
        { key: "quad-roots-sum", selectedKeys: ["D"], answerText: null, isCorrect: true, awarded: 1, secs: 36 },
        { key: "ci-half-yearly", selectedKeys: [], answerText: "1025", isCorrect: true, awarded: 2, secs: 72 },
        { key: "profit-loss-markup", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 34 },
        { key: "prob-cards-nat", selectedKeys: ["D"], answerText: null, isCorrect: false, awarded: -0.5, secs: 88 },
        { key: "floor-mermaid", selectedKeys: ["A"], answerText: null, isCorrect: true, awarded: 1, secs: 47 },
        { key: "syllogism-only-few", selectedKeys: ["C"], answerText: null, isCorrect: true, awarded: 1, secs: 41 },
        { key: "ineq-tf", selectedKeys: ["T"], answerText: null, isCorrect: true, awarded: 1, secs: 16 },
        { key: "di-ratio-msq", selectedKeys: ["A", "B"], answerText: null, isCorrect: false, awarded: 0, secs: 94 },
        { key: "blood-rel-1", selectedKeys: ["B"], answerText: null, isCorrect: true, awarded: 1, secs: 31 },
      ],
    },
  ]

  let latestAttemptId = ""
  for (const take of takes) {
    const score = take.responses.reduce((s, r) => s + r.awarded, 0)
    const correctCount = take.responses.filter((r) => r.isCorrect === true).length
    const incorrectCount = take.responses.filter((r) => r.isCorrect === false).length
    const unansweredCount = take.responses.filter((r) => r.isCorrect === null).length
    const startedAt = daysAgoAtIst(take.daysAgo, 18, 0)
    const submittedAt = new Date(startedAt.getTime() + take.totalSecs * 1000)

    const attempt = await prisma.attempt.create({
      data: {
        workspaceId,
        assessmentId: miniMock.id,
        versionId: miniMockVersionId,
        userId,
        status: AttemptStatus.EVALUATED,
        score,
        maxScore: totalMarks,
        correctCount,
        incorrectCount,
        unansweredCount,
        timeSpentSeconds: take.totalSecs,
        startedAt,
        submittedAt,
        evaluatedAt: submittedAt,
      },
      select: { id: true },
    })
    latestAttemptId = attempt.id

    for (const r of take.responses) {
      const q = questionByKey.get(r.key)!
      const resp = await prisma.attemptResponse.create({
        data: {
          workspaceId,
          attemptId: attempt.id,
          questionId: q.id,
          answerText: r.answerText,
          isCorrect: r.isCorrect,
          awardedMarks: r.awarded,
          timeSpentSeconds: r.secs,
          answeredAt: r.isCorrect === null ? null : submittedAt,
        },
        select: { id: true },
      })
      if (r.selectedKeys.length) {
        await prisma.attemptResponseOption.createMany({
          data: r.selectedKeys.map((sk) => ({
            workspaceId,
            responseId: resp.id,
            questionOptionId: q.optionIdByKey.get(sk)!,
          })),
        })
      }
    }
  }

  console.log(
    JSON.stringify(
      {
        status: "seeded",
        email: DEMO_EMAIL,
        workspaceSlug: DEMO_WORKSPACE_SLUG,
        ibpsExamId: ibpsExam.id,
        sbiExamId: sbiExam.id,
        sharedQuantSubjectId: subjectIdByKey.get("quant"),
        practiceSessionId: activeSession1.id,
        miniMockId: miniMock.id,
        sbiMockId: sbiMock.id,
        latestAttemptId,
        questionsCount: QUESTION_SPECS.length,
        passwordSource: process.env.BANKING_DEMO_PASSWORD
          ? "env:BANKING_DEMO_PASSWORD"
          : "ephemeral-random",
      },
      null,
      2
    )
  )
}

main()
  .catch((err) => {
    console.error("Banking demo seed failed:", err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
