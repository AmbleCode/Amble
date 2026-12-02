import { afterEach, describe, expect, it } from "vitest";
import {
  hiddenModelsForScope,
  isModelHidden,
  migrateModelVisibilityState,
  modelVisibilityScope,
  useModelVisibilityStore,
} from "./model-visibility-store";

describe("model visibility store", () => {
  afterEach(() => {
    useModelVisibilityStore.setState({ hiddenByScope: {} });
  });

  it("hides and restores one model without touching the rest of the scope", () => {
    const scope = modelVisibilityScope("host-a", "codex");
    const store = useModelVisibilityStore.getState();
    store.setModelVisible(scope, "gpt-5", false);
    store.setModelVisible(scope, "gpt-6", false);

    expect(
      isModelHidden(useModelVisibilityStore.getState().hiddenByScope, "host-a", "codex", "gpt-5"),
    ).toBe(true);
    expect(
      hiddenModelsForScope(useModelVisibilityStore.getState().hiddenByScope, "host-a", "codex"),
    ).toEqual(["gpt-5", "gpt-6"]);

    useModelVisibilityStore.getState().setModelVisible(scope, "gpt-5", true);

    expect(
      isModelHidden(useModelVisibilityStore.getState().hiddenByScope, "host-a", "codex", "gpt-5"),
    ).toBe(false);
    expect(modelVisibilityScope("host-a", "claude")).not.toBe(scope);
  });

  it("drops an empty scope instead of leaving a tombstone", () => {
    const scope = modelVisibilityScope("host-a", "codex");
    useModelVisibilityStore.getState().setModelVisible(scope, "gpt-5", false);
    useModelVisibilityStore.getState().setModelVisible(scope, "gpt-5", true);

    expect(useModelVisibilityStore.getState().hiddenByScope).toEqual({});
  });

  it("ignores invalid persisted state", () => {
    expect(migrateModelVisibilityState({ hiddenByScope: { a: [1] } })).toEqual({
      hiddenByScope: {},
    });
  });
});
