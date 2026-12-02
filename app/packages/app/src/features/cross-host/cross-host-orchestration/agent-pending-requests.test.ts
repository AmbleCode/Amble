import { describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import { inspectPendingRequests } from "./agent-pending-requests";

const question: AgentPermissionRequest = {
  id: "permission-async",
  provider: "codex",
  name: "request_user_input_async",
  kind: "question",
  input: {
    questions: [
      { id: "0", header: "Question 1", question: "Which computer?", options: [{ label: "Mac" }] },
    ],
  },
};
describe("pending request projection", () => {
  it("preserves normalized questions and redacts nested credentials, bearer values and links", () => {
    const result = inspectPendingRequests([
      {
        ...question,
        input: {
          ...question.input,
          api_key: "private-api-key",
          env: { ACCESS_TOKEN: "private-token" },
          command:
            "curl -H 'Authorization: Bearer private-value' https://example.test/?token=private-link",
        },
      },
    ]);
    expect(result.pendingRequests[0].request.input?.questions).toEqual(question.input?.questions);
    expect(result.pendingRequestsTruncated).toBe(false);
    expect(JSON.stringify(result)).not.toMatch(
      /private-api-key|private-token|private-value|private-link/,
    );
  });
  it("marks long and colliding projected keys as incomplete", () => {
    for (const input of [
      { ["x".repeat(201)]: "value" },
      { ["x".repeat(200) + "a"]: "first", ["x".repeat(200) + "b"]: "second" },
      { "https://one.test": "first", "https://two.test": "second" },
    ]) {
      const result = inspectPendingRequests([{ ...question, input }]);
      expect(result.pendingRequestsTruncated).toBe(true);
      expect(result.pendingRequests[0].truncated).toBe(true);
      expect(Object.keys(result.pendingRequests[0].request.input!)).toHaveLength(1);
    }
  });
  it("preserves opaque request identity, reporting an omitted oversized identity explicitly", () => {
    const id = "x".repeat(10_000);
    expect(inspectPendingRequests([{ ...question, id }])).toEqual({
      pendingRequests: [],
      pendingRequestCount: 1,
      pendingRequestsTruncated: true,
    });
  });
});
