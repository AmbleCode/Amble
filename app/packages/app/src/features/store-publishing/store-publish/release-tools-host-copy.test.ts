import { describe, expect, it } from "vitest";
import { storePublishToolsToolkitResources } from "@/i18n/resources/store-publish-tools-toolkit";
import { listFastlaneActionCatalog } from "../../../../../server/src/features/store-publishing/store-submission/fastlane-actions";
import { RELEASE_TOOL_REQUIREMENTS } from "../../../../../server/src/features/store-publishing/store-submission/requirement-messages";
import { englishToolkitText, localizeToolMessage } from "./release-tools-model";

const english = storePublishToolsToolkitResources.en.toolkit;

// Host text is translated by matching the bundled English, so any drift silently
// leaves that line in English for everyone else.
describe("release tools host copy", () => {
  it("bundles the same English label and description the host sends for every action", () => {
    const actions: Record<string, { label: string; hint: string }> = english.actions;
    for (const entry of listFastlaneActionCatalog()) {
      expect(actions[entry.id.replace(/[^a-zA-Z0-9]/g, "_")], entry.id).toEqual({
        label: entry.label,
        hint: entry.summary,
      });
    }
  });

  it("can translate every line that says what a project is still missing", () => {
    for (const text of Object.values(RELEASE_TOOL_REQUIREMENTS)) {
      expect(
        localizeToolMessage(text, (path) => `translated:${path}`),
        text,
      ).toMatch(/^translated:messages\./);
    }
  });

  it("does not point to saved tool output after a successful run", () => {
    expect(englishToolkitText("messages.toolFinished")).toBe("The tool finished.");
  });
});
