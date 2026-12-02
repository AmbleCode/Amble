import { expect, test } from "vitest";
import type { TFunction } from "i18next";
import { localizePublishText } from "./publish-errors";

// A host built before the Amble rename saved credentials under .lyre/store and said
// "never uploaded to Lyre." The current client must still localize that message.
const t = ((key: string, params?: Record<string, unknown>) =>
  `${key}:${String(params?.file ?? "")}`) as unknown as TFunction;

test.each([
  "Saved to .amble/store/key.json on this computer. It is never uploaded to Amble.",
  "Saved to .lyre/store/key.json on this computer. It is never uploaded to Lyre.",
])("localizes the host credential notice %s", (text) => {
  expect(localizePublishText(t, text)).toBe("storePublish.host.savedCredential:key.json");
});
