import { PROVIDER_ID_PATTERN } from "@getpaseo/protocol/provider-config";
import { describe, expect, it } from "vitest";
import {
  createInstanceId,
  listProviderCopies,
  newInstanceConfig,
  readBaseProviderId,
  createCustomCommandId,
  newCustomCommandConfig,
} from "./instance";

const taken = (...ids: string[]) => new Set(ids);

describe("createInstanceId", () => {
  it("joins the base provider and the slugified name", () => {
    expect(createInstanceId("claude", "  Work Account! ", taken("claude"))).toBe(
      "claude-work-account",
    );
  });

  it("numbers an id that another provider already holds", () => {
    expect(createInstanceId("codex", "Work", taken("codex-work", "codex-work-2"))).toBe(
      "codex-work-3",
    );
  });

  it("numbers the base when the name has no letters or digits it can keep", () => {
    expect(createInstanceId("claude", "仕事", taken("claude"))).toBe("claude-2");
  });

  it.each(["acme.agent", "my_provider", "9router"])("makes a valid id from base %s", (base) => {
    expect(createInstanceId(base, "Work", taken(base))).toMatch(PROVIDER_ID_PATTERN);
  });
});

describe("readBaseProviderId", () => {
  it("is the provider itself for a registered provider", () => {
    expect(readBaseProviderId({ provider: "claude" }, {})).toBe("claude");
  });

  it("is the base for an instance", () => {
    expect(readBaseProviderId({ provider: "claude-work", extends: "claude" }, {})).toBe("claude");
  });

  it("is nothing for a custom agent command, which has no base to copy", () => {
    expect(readBaseProviderId({ provider: "junie" }, { junie: { extends: "acp" } })).toBeNull();
  });
});

describe("newInstanceConfig", () => {
  it("keeps its own folder when asked", () => {
    expect(newInstanceConfig({ baseId: "claude", name: " Work ", instanceDir: true })).toEqual({
      extends: "claude",
      label: "Work",
      instanceDir: true,
    });
  });

  it("omits the folder setting when turned off", () => {
    expect(newInstanceConfig({ baseId: "claude", name: "Work", instanceDir: false })).toEqual({
      extends: "claude",
      label: "Work",
    });
  });
});

describe("listProviderCopies", () => {
  it("lists only the copies a user made", () => {
    const entries = [
      "claude",
      "claude-work",
      "junie",
      "other-computer",
      "codex-account",
      "codex-key",
    ].map((provider) => ({ provider }));
    const configured = {
      "claude-work": { extends: "claude" },
      junie: { extends: "acp" },
      "other-computer": { extends: "remote" },
      "codex-account": { extends: "codex", params: { ambleCliAccount: true } },
      "codex-key": { extends: "codex", params: { ambleDirectKey: true } },
    };
    expect(listProviderCopies(entries, configured)).toEqual([
      { provider: "claude-work", extends: "claude" },
    ]);
  });
});

describe("a custom command provider", () => {
  it("never takes a registry ID or the ACP base", () => {
    expect(createCustomCommandId("Goose", [], ["goose"])).toBe("goose-2");
    expect(createCustomCommandId("acp", [], [])).toBe("acp-2");
    expect(createCustomCommandId("My agent", ["my-agent"], [])).toBe("my-agent-2");
  });

  it("is an ACP entry started by the typed command", () => {
    expect(newCustomCommandConfig(" My agent ", ["my-agent", "--acp"])).toEqual({
      extends: "acp",
      label: "My agent",
      command: ["my-agent", "--acp"],
    });
  });
});

describe("a new provider's ID", () => {
  it("never takes a built-in provider's ID, even while the host's list is empty", () => {
    expect(createInstanceId("", "Claude", new Set())).toBe("claude-2");
  });
});
