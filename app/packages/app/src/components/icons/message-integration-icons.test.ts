import { expect, test } from "vitest";
import { IntegrationConnectionProviderSchema } from "@getpaseo/protocol/messages";
import { MESSAGE_INTEGRATION_MARK_ICONS } from "./message-integration-icons";

test("maps every integration connection provider to its own mark", () => {
  expect(Object.keys(MESSAGE_INTEGRATION_MARK_ICONS).sort()).toEqual(
    [...IntegrationConnectionProviderSchema.options].sort(),
  );
});

test("no two providers share a mark", () => {
  const marks = Object.values(MESSAGE_INTEGRATION_MARK_ICONS);
  expect(new Set(marks).size).toBe(marks.length);
});
