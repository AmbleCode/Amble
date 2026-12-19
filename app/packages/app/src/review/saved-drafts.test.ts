import AsyncStorage from "@react-native-async-storage/async-storage";
import { describe, expect, it } from "vitest";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { normalizePersistedState, SerializedReviewDraftStateSchema } from "./state";

const date = "2026-10-16T12:00:00Z";
const ordinary = {
  id: "ordinary",
  filePath: "a.ts",
  side: "new" as const,
  lineNumber: 1,
  body: "Keep this comment",
  createdAt: date,
  updatedAt: date,
};
const suggested = {
  ...ordinary,
  id: "suggested",
  body: "A note\n\nReplacement suggestion: 1-1\n\n```suggestion\nreplacement();\n```",
};
/** What a version with suggestions and reviewed-file marks saved. */
const saved = {
  drafts: {
    key: [ordinary, { ...suggested, suggestion: { version: 1, replacement: "replacement();" } }],
  },
  progress: {
    scope: {
      "a.ts": { scopeKey: "scope", revision: "r", fileRevision: "f", reviewedAt: date },
    },
  },
};
const kept = { drafts: { key: [ordinary, suggested] } };

describe("review drafts saved by an earlier version", () => {
  it("keeps every comment and its text through a version migration", () => {
    expect(normalizePersistedState(saved)).toEqual(kept);
  });

  it("loads from storage instead of being discarded as unrecognised", async () => {
    await AsyncStorage.setItem("review-test", JSON.stringify({ state: saved, version: 3 }));
    const storage = createValidatedPersistStorage(AsyncStorage, SerializedReviewDraftStateSchema);
    expect(await storage.getItem("review-test")).toEqual({ state: kept, version: 3 });
    expect(await AsyncStorage.getItem("review-test")).not.toBeNull();
    await AsyncStorage.removeItem("review-test");
  });
});
