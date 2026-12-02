import { expect, test } from "vitest";
import {
  ReadProjectConfigRequestMessageSchema,
  ReadProjectConfigResponseMessageSchema,
} from "../../src/messages.js";
import { validateWSOutboundMessage } from "../../src/validation/ws-outbound.js";

const request = { type: "read_project_config_request", requestId: "preview", repoRoot: "/project" };
const payload = {
  requestId: "preview",
  repoRoot: "/project",
  ok: true,
  config: null,
  revision: null,
};

test("old config requests and responses still parse without preview fields", () => {
  expect(ReadProjectConfigRequestMessageSchema.safeParse(request).success).toBe(true);
  expect(
    ReadProjectConfigResponseMessageSchema.safeParse({
      type: "read_project_config_response",
      payload,
    }).success,
  ).toBe(true);
});

test("invalid requested ports fail structural validation", () => {
  for (const previewPort of [0, 65536, 1.5]) {
    expect(
      ReadProjectConfigRequestMessageSchema.safeParse({ ...request, previewPort }).success,
    ).toBe(false);
  }
});

test.each([
  {
    status: "ready",
    scripts: { preview: { type: "service", command: "npm run dev", port: 5173 } },
  },
  { status: "manual", reason: "Existing configuration" },
])("generated client validator accepts preview plan $status", (previewPlan) => {
  const message = { type: "read_project_config_response", payload: { ...payload, previewPlan } };
  expect(ReadProjectConfigResponseMessageSchema.safeParse(message).success).toBe(true);
  const result = validateWSOutboundMessage({ type: "session", message });
  expect(result).toMatchObject({ success: true, data: { message: { payload: { previewPlan } } } });
});
