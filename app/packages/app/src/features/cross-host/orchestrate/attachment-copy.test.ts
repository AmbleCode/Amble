import { createInstance } from "i18next";
import { expect, test } from "vitest";
import { en } from "@/features/navigation/i18n-overlay/locales/en";

test("Orchestrate describes draft attachments with readable pluralized copy", async () => {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  expect(i18n.t("orchestrate.attachmentsTravel", { count: 1 })).toBe(
    "This chat's 1 attachment travels with the run.",
  );
  expect(i18n.t("orchestrate.attachmentsTravel", { count: 2 })).toBe(
    "This chat's 2 attachments travel with the run.",
  );
  expect(i18n.t("orchestrate.attachmentsUnsupported", { count: 2 })).toContain(
    "Remove them, or use On this computer.",
  );
});
