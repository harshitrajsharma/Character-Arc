// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import {
  assessmentAnalysisHint,
  breadcrumbPath,
  breadcrumbWorkspace,
  examSubjectHint,
  presentDestination,
  segmentIdentity,
} from "@/components/navigation/breadcrumb-model"

const workspace = "learner"
const home = "/workspace/learner"
const assessments = home + "/assessments"
const paper = assessments + "/paper"
const analysis = assessments + "/attempts/attempt/analysis"
const paperTrail = {
  segments: [
    { label: "Workspace", href: home },
    { label: "Assessments", href: assessments },
    { label: "Combinatorics", href: paper },
  ],
}

describe("breadcrumb presentation", () => {
  test("anticipates an assessment result and reuses the three ancestor identities", () => {
    const forward = presentDestination({
      pathname: analysis,
      workspace,
      committed: paperTrail,
      hint: assessmentAnalysisHint(workspace, "paper", "Combinatorics"),
    })
    expect(forward?.segments.map(({ label }) => label)).toEqual([
      "Workspace",
      "Assessments",
      "Combinatorics",
      "Analysis",
    ])
    expect(
      forward?.segments
        .slice(0, 3)
        .map((item) => segmentIdentity(analysis, item))
    ).toEqual(paperTrail.segments.map((item) => segmentIdentity(paper, item)))
    expect(forward?.phase).toBe("anticipated")

    const reverse = presentDestination({
      pathname: paper,
      workspace,
      committed: forward,
    })
    expect(reverse?.segments).toEqual(paperTrail.segments)
    expect(reverse?.backHref).toBe(assessments)
  })

  test("keeps builder and paper identity stable and gives real failures priority over history", () => {
    const builder = paper + "/edit"
    const preview = presentDestination({
      pathname: builder,
      workspace,
      committed: paperTrail,
      hint: { label: "Combinatorics", id: paper },
    })
    expect(
      preview?.segments.map((item) => segmentIdentity(builder, item))
    ).toEqual([home, assessments, paper])
    expect(
      segmentIdentity(paper, { label: "Renamed paper", href: paper })
    ).toBe(paper)
    expect(
      presentDestination({
        pathname: paper,
        workspace,
        known: paperTrail,
        unavailable: true,
      })?.segments.map(({ label }) => label)
    ).toEqual(["Workspace", "Assessments", "Unavailable"])
  })

  test("keeps the verified exam ancestor in a subject or chapter deep link", () => {
    const exam = home + "/exam-prep/exam"
    const subject = exam + "/subjects/subject"
    expect(breadcrumbPath(subject + "?stage=test&chapterId=chapter")).toBe(
      subject
    )
    const preview = presentDestination({
      pathname: subject,
      workspace,
      hint: examSubjectHint(workspace, "exam", "GATE", "Discrete mathematics"),
    })
    expect(preview?.segments.map(({ label }) => label)).toEqual([
      "Workspace",
      "Exam Prep",
      "GATE",
      "Discrete mathematics",
    ])
  })

  test("settles the static Exam Prep overview without a leaf registration", () => {
    const path = home + "/exam-prep"
    const destination = presentDestination({
      pathname: path,
      workspace,
      committed: {
        segments: [
          { label: "Workspace", href: home },
          { label: "Exam Prep", href: path },
          { label: "One exam", href: path + "/exam" },
        ],
      },
    })
    expect(destination?.phase).toBe("resolved")
    expect(destination?.segments.map(({ label }) => label)).toEqual([
      "Workspace",
      "Exam Prep",
    ])
  })

  test("uses a neutral current destination where metadata is unknown", () => {
    expect(
      presentDestination({ pathname: analysis, workspace })?.segments.map(
        ({ label }) => label
      )
    ).toEqual(["Workspace", "Assessments", "Loading…"])
    const other = "/workspace/learner-other/assessments/paper"
    expect(breadcrumbWorkspace(other)).toBe("learner-other")
    expect(
      presentDestination({ pathname: other, workspace: null })?.segments
    ).toEqual([{ label: "Loading…", id: "loading:" + other }])
    expect(breadcrumbPath("//example.org/workspace/learner")).toBeNull()
  })
})
