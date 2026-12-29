import {
  defineCapabilityDeclarations,
  defineLegacyCapabilities,
} from "../../capabilities"

export const mockTestsCapabilities = defineLegacyCapabilities([
  [
    "assessment.inventory.read",
    "read",
    "ordinary",
    "read",
    ["assessment.get-questions", "assessment.list", "question.list"],
  ],
  [
    "assessment.results.read",
    "read",
    "ordinary",
    "read",
    ["attempt.get-analysis", "assessment.get-weak-topics", "attempt.list"],
  ],
  [
    "assessment.bank.author",
    "mutate",
    "author",
    null,
    ["question.create", "question.update"],
  ],
  [
    "assessment.draft.create",
    "mutate",
    "author",
    "write",
    ["assessment.create"],
  ],
  [
    "assessment.draft.edit",
    "mutate",
    "author",
    null,
    [
      "assessment.create-question",
      "assessment.update",
      "assessment.rename",
      "assessment.add-questions",
      "assessment.remove-question",
      "assessment.reorder-questions",
      "assessment.clone",
    ],
  ],
  [
    "assessment.publish.legacy",
    "mutate",
    "publication",
    null,
    ["assessment.publish"],
  ],
  [
    "assessment.remove",
    "mutate",
    "destructive",
    null,
    ["question.delete", "assessment.delete"],
  ],
  [
    "assessment.attempt.legacy",
    "mutate",
    "candidate",
    "write",
    [
      "attempt.create",
      "attempt.record-answer",
      "attempt.record-answers",
      "attempt.submit",
    ],
  ],
  [
    "assessment.attempt.abandon",
    "mutate",
    "candidate",
    null,
    ["attempt.abandon"],
  ],
])

export const mockTestsAuthoringCapabilities = defineCapabilityDeclarations([
  [
    "assessment.inventory.read",
    {
      effect: "read",
      boundary: "ordinary",
      minimumRole: "member",
      legacyOAuth: "read",
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.get-questions", "assessment.list", "question.list"],
  ],
  [
    "assessment.results.read",
    {
      effect: "read",
      boundary: "ordinary",
      minimumRole: "member",
      legacyOAuth: "read",
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["attempt.get-analysis", "assessment.get-weak-topics", "attempt.list"],
  ],
  [
    "assessment.readiness.read",
    {
      effect: "read",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.validate"],
  ],
  [
    "assessment.bank.author",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["question.create", "question.update"],
  ],
  [
    "assessment.bank.batch",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["question.create-batch"],
  ],
  [
    "assessment.draft.create",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: "write",
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.create"],
  ],
  [
    "assessment.draft.author",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    [
      "assessment.update",
      "assessment.add-questions",
      "assessment.reorder-questions",
    ],
  ],
  [
    "assessment.draft.compose",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.create-with-questions", "assessment.apply-paper-changes"],
  ],
  [
    "assessment.draft.edit",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: false,
      developerKeyEligible: true,
    },
    [
      "assessment.create-question",
      "assessment.rename",
      "assessment.remove-question",
      "assessment.clone",
    ],
  ],
  [
    "assessment.publish.legacy",
    {
      effect: "mutate",
      boundary: "publication",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: false,
      developerKeyEligible: true,
    },
    ["assessment.publish"],
  ],
  [
    "assessment.remove",
    {
      effect: "mutate",
      boundary: "destructive",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: false,
      developerKeyEligible: true,
    },
    ["question.delete", "assessment.delete"],
  ],
  [
    "assessment.attempt.legacy",
    {
      effect: "mutate",
      boundary: "candidate",
      minimumRole: "member",
      legacyOAuth: "write",
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    [
      "attempt.create",
      "attempt.record-answer",
      "attempt.record-answers",
      "attempt.submit",
    ],
  ],
  [
    "assessment.attempt.abandon",
    {
      effect: "mutate",
      boundary: "candidate",
      minimumRole: "member",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: false,
      developerKeyEligible: true,
    },
    ["attempt.abandon"],
  ],
])

export const mockTestsCompleteLoopCapabilities = defineCapabilityDeclarations([
  [
    "assessment.inventory.read",
    {
      effect: "read",
      boundary: "ordinary",
      minimumRole: "member",
      legacyOAuth: "read",
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    [
      "assessment.get-questions",
      "assessment.list",
      "question.list",
      "assessment.get-launch-url",
    ],
  ],
  [
    "assessment.results.read",
    {
      effect: "read",
      boundary: "ordinary",
      minimumRole: "member",
      legacyOAuth: "read",
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["attempt.get-analysis", "assessment.get-weak-topics", "attempt.list"],
  ],
  [
    "assessment.readiness.read",
    {
      effect: "read",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.validate"],
  ],
  [
    "assessment.bank.author",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["question.create", "question.update"],
  ],
  [
    "assessment.bank.batch",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["question.create-batch"],
  ],
  [
    "assessment.draft.create",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: "write",
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.create"],
  ],
  [
    "assessment.draft.author",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    [
      "assessment.update",
      "assessment.add-questions",
      "assessment.reorder-questions",
    ],
  ],
  [
    "assessment.draft.compose",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.create-with-questions", "assessment.apply-paper-changes"],
  ],
  [
    "assessment.draft.edit",
    {
      effect: "mutate",
      boundary: "author",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: false,
      developerKeyEligible: true,
    },
    [
      "assessment.create-question",
      "assessment.rename",
      "assessment.remove-question",
      "assessment.clone",
    ],
  ],
  [
    "assessment.publish.private",
    {
      effect: "mutate",
      boundary: "publication",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.publish-private"],
  ],
  [
    "assessment.publish.workspace",
    {
      effect: "mutate",
      boundary: "publication",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    ["assessment.publish-workspace"],
  ],
  [
    "assessment.publish.legacy",
    {
      effect: "mutate",
      boundary: "publication",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: false,
      developerKeyEligible: true,
    },
    ["assessment.publish"],
  ],
  [
    "assessment.remove",
    {
      effect: "mutate",
      boundary: "destructive",
      minimumRole: "writer",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: false,
      developerKeyEligible: true,
    },
    ["question.delete", "assessment.delete"],
  ],
  [
    "assessment.attempt.legacy",
    {
      effect: "mutate",
      boundary: "candidate",
      minimumRole: "member",
      legacyOAuth: "write",
      legacyDeveloperKey: true,
      oauthEligible: true,
      developerKeyEligible: true,
    },
    [
      "attempt.create",
      "attempt.record-answer",
      "attempt.record-answers",
      "attempt.submit",
    ],
  ],
  [
    "assessment.attempt.abandon",
    {
      effect: "mutate",
      boundary: "candidate",
      minimumRole: "member",
      legacyOAuth: null,
      legacyDeveloperKey: true,
      oauthEligible: false,
      developerKeyEligible: true,
    },
    ["attempt.abandon"],
  ],
])

export const mockTestsConsolidatedCapabilities = {
  ...mockTestsCompleteLoopCapabilities,
  ...defineCapabilityDeclarations([
    [
      "assessment.inventory.read",
      {
        effect: "read",
        boundary: "ordinary",
        minimumRole: "member",
        legacyOAuth: null,
        legacyDeveloperKey: false,
        oauthEligible: true,
        developerKeyEligible: true,
      },
      ["assessment.query"],
    ],
    [
      "assessment.results.read",
      {
        effect: "read",
        boundary: "ordinary",
        minimumRole: "member",
        legacyOAuth: null,
        legacyDeveloperKey: false,
        oauthEligible: true,
        developerKeyEligible: true,
      },
      ["attempt.query"],
    ],
    [
      "assessment.draft.edit",
      {
        effect: "mutate",
        boundary: "author",
        minimumRole: "writer",
        legacyOAuth: null,
        legacyDeveloperKey: false,
        oauthEligible: false,
        developerKeyEligible: true,
      },
      ["assessment.manage-draft"],
    ],
    [
      "assessment.attempt.legacy",
      {
        effect: "mutate",
        boundary: "candidate",
        minimumRole: "member",
        legacyOAuth: null,
        legacyDeveloperKey: false,
        oauthEligible: true,
        developerKeyEligible: true,
      },
      ["attempt.manage"],
    ],
    [
      "assessment.remove",
      {
        effect: "mutate",
        boundary: "destructive",
        minimumRole: "writer",
        legacyOAuth: null,
        legacyDeveloperKey: false,
        oauthEligible: false,
        developerKeyEligible: true,
      },
      ["mock-tests.delete"],
    ],
  ]),
}

export const mockTestsQuestionShuffleCapabilities = {
  ...mockTestsConsolidatedCapabilities,
}

export const mockTestsErgonomicsCapabilities = {
  ...mockTestsQuestionShuffleCapabilities,
  ...defineCapabilityDeclarations([
    [
      "assessment.inventory.read",
      {
        effect: "read",
        boundary: "ordinary",
        minimumRole: "member",
        legacyOAuth: null,
        legacyDeveloperKey: false,
        oauthEligible: true,
        developerKeyEligible: true,
      },
      ["assessment.get-detail"],
    ],
  ]),
}

export const mockTestsQuestionTagsCapabilities = {
  ...mockTestsErgonomicsCapabilities,
}

export const mockTestsPracticeRoomCapabilities = {
  ...mockTestsQuestionTagsCapabilities,
  ...defineCapabilityDeclarations([
    [
      "practice.session.create",
      {
        effect: "mutate",
        boundary: "candidate",
        minimumRole: "member",
        legacyOAuth: null,
        legacyDeveloperKey: false,
        oauthEligible: true,
        developerKeyEligible: true,
      },
      ["practice.create-session"],
    ],
    [
      "practice.insights.read",
      {
        effect: "read",
        boundary: "ordinary",
        minimumRole: "member",
        legacyOAuth: null,
        legacyDeveloperKey: false,
        oauthEligible: true,
        developerKeyEligible: true,
      },
      ["practice.query"],
    ],
  ]),
}

export const mockTestsRecentActivityCapabilities = {
  ...mockTestsPracticeRoomCapabilities,
}

export const mockTestsQuestionSourceMarksCapabilities = {
  ...mockTestsRecentActivityCapabilities,
}
