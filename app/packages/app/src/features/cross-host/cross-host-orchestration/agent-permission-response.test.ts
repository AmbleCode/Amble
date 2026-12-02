import { describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import {
  CrossHostAgentPermissionResponseSchema,
  type CrossHostAgentPermissionResponse,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import {
  matchesCrossHostPermissionResolution,
  prepareCrossHostPermissionResponse,
} from "./agent-permission-response";

const question: AgentPermissionRequest = {
  id: "permission-question",
  provider: "codex",
  kind: "question",
  name: "request_user_input_async",
  input: {
    questions: [
      { header: "Computer", question: "Which computer?", options: [] },
      { header: "Task", question: "What next?", options: [] },
    ],
  },
};
const answer = {
  behavior: "allow",
  updatedInput: { answers: { Computer: "Mac", Task: "Continue" } },
} as const;
const approve: AgentPermissionRequest = {
  id: "permission-tool",
  provider: "custom-acp",
  kind: "tool",
  name: "shell",
  actions: [
    { id: "once-id", label: "Allow once", behavior: "allow" },
    { id: "lasting-id", label: "Always allow", behavior: "allow" },
    { id: "deny-id", label: "Deny", behavior: "deny" },
  ],
};

describe("exact native permission response preparation", () => {
  it("preserves complete explicit answers and validates every current question header", () => {
    expect(prepareCrossHostPermissionResponse([question], question.id, answer)).toEqual(answer);
    const multi = {
      behavior: "allow",
      updatedInput: { answers: { Computer: "Mac, Windows", Task: "Continue" } },
    } as const;
    const parsed = CrossHostAgentPermissionResponseSchema.parse(multi);
    expect(prepareCrossHostPermissionResponse([question], question.id, parsed)).toEqual(multi);
  });
  it("preserves explicit allowEmpty, Other/free text and native multi-select encodings", () => {
    for (const form of [
      { header: "Computer", question: "Optional note", options: [], allowEmpty: true, value: "" },
      {
        header: "Computer",
        question: "Custom choice",
        options: [{ label: "Mac" }],
        isOther: true,
        value: "Windows",
      },
      {
        header: "Computer",
        question: "Custom choice",
        options: [{ label: "Mac" }],
        allowOther: true,
        value: "Windows",
      },
      {
        header: "Computer",
        question: "Several choices",
        options: [{ label: "Mac, Intel" }, { label: "Windows" }],
        multiSelect: true,
        value: "Mac, Intel, Windows",
      },
      {
        header: "Computer",
        question: "Overlapping labels",
        options: [{ label: "A, B" }, { label: "A" }, { label: "B, C" }],
        multiSelect: true,
        value: "A, B, C",
      },
      {
        header: "Computer",
        question: "Several/custom choices",
        options: [{ label: "Mac" }],
        multiSelect: true,
        allowOther: true,
        value: "Mac, a custom answer",
      },
    ]) {
      const { value, ...currentQuestion } = form;
      const pending = { ...question, input: { questions: [currentQuestion] } };
      const explicit = {
        behavior: "allow",
        updatedInput: { answers: { Computer: value } },
      } as const;
      expect(prepareCrossHostPermissionResponse([pending], pending.id, explicit)).toEqual(explicit);
    }
  });
  it("rejects implicit empty answers and values outside a fixed native choice contract", () => {
    for (const currentQuestion of [
      { header: "Computer", question: "Required", options: [] },
      { header: "Computer", question: "Pick", options: [{ label: "Mac" }], allowEmpty: true },
    ])
      expect(() =>
        prepareCrossHostPermissionResponse(
          [{ ...question, input: { questions: [currentQuestion] } }],
          question.id,
          { behavior: "allow", updatedInput: { answers: { Computer: "" } } },
        ),
      ).toThrow("CROSS_HOST_PERMISSION_ANSWERS_REQUIRED");
    expect(() =>
      prepareCrossHostPermissionResponse(
        [
          {
            ...question,
            input: {
              questions: [{ header: "Computer", question: "Pick", options: [{ label: "Mac" }] }],
            },
          },
        ],
        question.id,
        { behavior: "allow", updatedInput: { answers: { Computer: "Windows" } } },
      ),
    ).toThrow("CROSS_HOST_PERMISSION_ANSWER_INVALID");
  });
  it.each([
    { behavior: "allow" },
    { behavior: "allow", updatedInput: { answers: { Computer: "Mac" } } },
    {
      behavior: "allow",
      updatedInput: { answers: { Computer: "Mac", Task: "Continue", Unexpected: "Extra" } },
    },
  ])(
    "rejects incomplete or extra answers instead of native first-option fallback (%j)",
    (response) => {
      expect(() =>
        prepareCrossHostPermissionResponse(
          [question],
          question.id,
          response as CrossHostAgentPermissionResponse,
        ),
      ).toThrow("CROSS_HOST_PERMISSION_ANSWERS_REQUIRED");
    },
  );
  it("refuses missing or ambiguous live requests and unsupported question forms", () => {
    expect(() => prepareCrossHostPermissionResponse(undefined, question.id, answer)).toThrow(
      "CROSS_HOST_PENDING_REQUESTS_UNAVAILABLE",
    );
    expect(() => prepareCrossHostPermissionResponse([], question.id, answer)).toThrow(
      "CROSS_HOST_PERMISSION_NOT_PENDING",
    );
    expect(() =>
      prepareCrossHostPermissionResponse([question, question], question.id, answer),
    ).toThrow("CROSS_HOST_PERMISSION_NOT_PENDING");
    for (const input of [
      undefined,
      { questions: [] },
      { questions: [{ question: "No canonical header" }] },
      {
        questions: [
          { header: "Same", question: "First?", options: [] },
          { header: "Same", question: "Second?", options: [] },
        ],
      },
    ])
      expect(() =>
        prepareCrossHostPermissionResponse([{ ...question, input }], question.id, answer),
      ).toThrow("CROSS_HOST_PERMISSION_FORM_UNSUPPORTED");
  });
  it("requires an explicit native action, preventing ACP once-to-always fallback", () => {
    for (const pending of [
      approve,
      { ...approve, actions: approve.actions!.filter((action) => action.id === "lasting-id") },
    ])
      expect(() =>
        prepareCrossHostPermissionResponse([pending], pending.id, { behavior: "allow" }),
      ).toThrow("CROSS_HOST_PERMISSION_ACTION_REQUIRED");
    expect(
      prepareCrossHostPermissionResponse([approve], approve.id, {
        behavior: "allow",
        selectedActionId: "once-id",
      }),
    ).toEqual({ behavior: "allow", selectedActionId: "once-id" });
    // An explicit target-native lasting choice is distinct from choosing a default.
    expect(
      prepareCrossHostPermissionResponse([approve], approve.id, {
        behavior: "allow",
        selectedActionId: "lasting-id",
      }),
    ).toEqual({ behavior: "allow", selectedActionId: "lasting-id" });
  });
  it("rejects unknown, duplicate and behavior-mismatched actions", () => {
    for (const response of [
      { behavior: "allow", selectedActionId: "foreign" },
      { behavior: "deny", selectedActionId: "once-id" },
      { behavior: "allow", selectedActionId: "deny-id" },
    ] as const)
      expect(() => prepareCrossHostPermissionResponse([approve], approve.id, response)).toThrow(
        "CROSS_HOST_PERMISSION_ACTION_INVALID",
      );
    expect(() =>
      prepareCrossHostPermissionResponse(
        [{ ...approve, actions: [approve.actions![0]!, approve.actions![0]!] }],
        approve.id,
        { behavior: "allow", selectedActionId: "once-id" },
      ),
    ).toThrow("CROSS_HOST_PERMISSION_ACTION_INVALID");
  });
  it.each(["plan", "mode", "other"] as const)(
    "forwards explicit current %s actions without inventing another execution owner",
    (kind) => {
      const pending = { ...approve, kind };
      expect(
        prepareCrossHostPermissionResponse([pending], pending.id, {
          behavior: "allow",
          selectedActionId: "once-id",
        }),
      ).toEqual({ behavior: "allow", selectedActionId: "once-id" });
      expect(
        prepareCrossHostPermissionResponse([pending], pending.id, {
          behavior: "deny",
          selectedActionId: "deny-id",
        }),
      ).toEqual({ behavior: "deny", selectedActionId: "deny-id" });
      expect(() =>
        prepareCrossHostPermissionResponse(
          [{ ...pending, provider: "codex", actions: undefined }],
          pending.id,
          { behavior: "allow" },
        ),
      ).toThrow("CROSS_HOST_PERMISSION_ACTION_REQUIRED");
    },
  );
  it("keeps audited generic denial and refuses an ambiguous custom cancellation contract", () => {
    expect(
      prepareCrossHostPermissionResponse([question], question.id, {
        behavior: "deny",
        message: "Not now",
      }),
    ).toEqual({ behavior: "deny", message: "Not now" });
    expect(() =>
      prepareCrossHostPermissionResponse([approve], approve.id, { behavior: "deny" }),
    ).toThrow("CROSS_HOST_PERMISSION_ACTION_REQUIRED");
    const cancellation = {
      ...approve,
      actions: approve.actions!.filter((action) => action.behavior === "allow"),
    };
    expect(() =>
      prepareCrossHostPermissionResponse([cancellation], cancellation.id, { behavior: "deny" }),
    ).toThrow("CROSS_HOST_PERMISSION_ACTIONS_UNAVAILABLE");
  });
  it("does not permit question input on a tool approval and preserves native empty-action decisions", () => {
    expect(() =>
      prepareCrossHostPermissionResponse([{ ...approve, actions: undefined }], approve.id, answer),
    ).toThrow("CROSS_HOST_PERMISSION_INPUT_DENIED");
    for (const actions of [undefined, []]) {
      for (const provider of ["codex", "claude", "opencode"]) {
        expect(
          prepareCrossHostPermissionResponse([{ ...approve, provider, actions }], approve.id, {
            behavior: "allow",
          }),
        ).toEqual({ behavior: "allow" });
        expect(
          prepareCrossHostPermissionResponse([{ ...approve, provider, actions }], approve.id, {
            behavior: "deny",
          }),
        ).toEqual({ behavior: "deny" });
      }
    }
  });
  it("refuses unadvertised ACP/custom decisions instead of native lasting allow/deny fallback", () => {
    for (const provider of ["custom-acp", "cursor", "unknown-native-profile"]) {
      for (const actions of [undefined, []]) {
        expect(() =>
          prepareCrossHostPermissionResponse([{ ...approve, provider, actions }], approve.id, {
            behavior: "allow",
          }),
        ).toThrow("CROSS_HOST_PERMISSION_ACTIONS_UNAVAILABLE");
        expect(() =>
          prepareCrossHostPermissionResponse(
            [{ ...question, provider, actions }],
            question.id,
            answer,
          ),
        ).toThrow("CROSS_HOST_PERMISSION_ACTIONS_UNAVAILABLE");
        expect(() =>
          prepareCrossHostPermissionResponse([{ ...approve, provider, actions }], approve.id, {
            behavior: "deny",
          }),
        ).toThrow("CROSS_HOST_PERMISSION_ACTIONS_UNAVAILABLE");
      }
    }
  });
  it("bounds ambiguous multi-select matching and rejects repeated selections", () => {
    const form = (labels: string[]) => ({
      ...question,
      input: {
        questions: [
          {
            header: "Computer",
            question: "Pick",
            options: labels.map((label) => ({ label })),
            multiSelect: true,
          },
        ],
      },
    });
    const response = (value: string) =>
      ({ behavior: "allow", updatedInput: { answers: { Computer: value } } }) as const;
    expect(() =>
      prepareCrossHostPermissionResponse([form(["Mac"])], question.id, response("Mac, Mac")),
    ).toThrow("CROSS_HOST_PERMISSION_ANSWER_INVALID");
    expect(() =>
      prepareCrossHostPermissionResponse(
        [form(Array.from({ length: 65 }, (_, index) => `Option ${index}`))],
        question.id,
        response("Option 0"),
      ),
    ).toThrow("CROSS_HOST_PERMISSION_FORM_UNSUPPORTED");
    expect(() =>
      prepareCrossHostPermissionResponse(
        [form(Array.from({ length: 14 }, () => "A"))],
        question.id,
        response(`${Array.from({ length: 14 }, () => "A").join(", ")}, missing`),
      ),
    ).toThrow("CROSS_HOST_PERMISSION_FORM_UNSUPPORTED");
  });
});

describe("permission response confirmation", () => {
  it("compares decision, selected action and exact answers independently of record key order", () => {
    expect(
      matchesCrossHostPermissionResolution(
        { behavior: "allow", updatedInput: { answers: { Task: "Continue", Computer: "Mac" } } },
        answer,
      ),
    ).toBe(true);
    for (const resolution of [
      { behavior: "allow" },
      { behavior: "deny" },
      { ...answer, selectedActionId: "other" },
      { behavior: "allow", updatedInput: { answers: { Computer: "Windows", Task: "Continue" } } },
      { ...answer, updatedPermissions: [{ rule: "any" }] },
    ])
      expect(matchesCrossHostPermissionResolution(resolution, answer)).toBe(false);
  });
});
