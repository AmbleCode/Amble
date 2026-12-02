import { expect, test } from "vitest";
import { ReadProjectConfigResponseMessageSchema } from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const previousPayload = {
  requestId: "read",
  repoRoot: "/approved",
  ok: true,
  config: null,
  revision: null,
};

test("new readers accept hosts without script discovery", () => {
  expect(
    ReadProjectConfigResponseMessageSchema.parse({
      type: "read_project_config_response",
      payload: previousPayload,
    }).payload,
  ).toEqual(previousPayload);
});

test("older config readers ignore the optional catalog and retain raw config", () => {
  const previousReader = ReadProjectConfigResponseMessageSchema.shape.payload.options[0].omit({
    scriptDiscovery: true,
  });
  const payload = {
    ...previousPayload,
    scriptDiscovery: { scripts: { dev: { command: "npm run dev" } }, suggestedNames: ["dev"] },
  };
  expect(previousReader.parse(payload)).toEqual(previousPayload);
  expect(
    ReadProjectConfigResponseMessageSchema.parse({ type: "read_project_config_response", payload })
      .payload,
  ).toEqual(payload);
  const wire = { type: "session", message: { type: "read_project_config_response", payload } };
  expect(validateWSOutboundMessage(wire)).toEqual({ success: true, data: wire, skipped: [] });
});
