import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect } from "vitest";
import { modelLendingEligibility, providerAccountSharingPolicy } from "./eligibility.js";
import { ModelLendingStore } from "./store.js";
import { ModelLendingService } from "./service.js";
import { ModelLendingDailyCounter } from "./daily-counter.js";

test("blocks identified account access while allowing API profiles and uncertain sources", () => {
  const definitions = {
    account: { enabled: true, cliAccountSource: "codex" },
    renamed: { enabled: true, cliAccountSource: "claude" },
    openCodeAccount: { enabled: true, cliAccountSource: "opencode", cliAccountService: "openai" },
    ompAccount: { enabled: true, cliAccountSource: "omp", cliAccountService: "anthropic" },
    ompCodex: { enabled: true, cliAccountSource: "omp", cliAccountService: "openai-codex" },
    renamedCopilot: { enabled: true, cliAccountSource: "copilot" },
    openCodeCopilot: {
      enabled: true,
      cliAccountSource: "opencode",
      cliAccountService: "github-copilot",
    },
    kimiSubscription: { enabled: true, directKeySource: "kimi-coding" },
    kimiGlobal: { enabled: true, directKeySource: "opencode-provider-kimi-code-plan-global" },
    kimiChina: { enabled: true, directKeySource: "opencode-provider-kimi-code-plan-cn" },
    kimiNative: { enabled: true, cliAccountSource: "omp", cliAccountService: "kimi-coding" },
    goSubscription: { enabled: true, directKeySource: "opencode-go" },
    alibabaPlan: { enabled: true, directKeySource: "opencode-provider-alibaba-coding-plan" },
    alibabaChinaPlan: {
      enabled: true,
      directKeySource: "opencode-provider-alibaba-coding-plan-cn",
    },
    cursorAlias: { enabled: true, derivedFromProviderId: "cursor" },
    kiroAlias: { enabled: true, derivedFromProviderId: "kiro" },
    codex: { enabled: true, directKeySource: "codex", derivedFromProviderId: "codex" },
    claude: { enabled: true, directKeySource: "claude", derivedFromProviderId: "claude" },
    opencode: { enabled: true },
    local: { enabled: true, derivedFromProviderId: "opencode" },
    proxy: { enabled: true, directKeySource: "codex", derivedFromProviderId: "codex" },
    otherAccount: { enabled: true, cliAccountSource: "gemini" },
    moonshotApi: { enabled: true, cliAccountSource: "omp", cliAccountService: "moonshot" },
    namedLikeAccount: { enabled: true, directKeySource: "deepseek" },
    kiro: { enabled: true, derivedFromProviderId: "opencode" },
    zenApi: { enabled: true, directKeySource: "opencode-zen" },
    alibabaApi: { enabled: true, directKeySource: "opencode-provider-alibaba" },
    alibabaTokens: { enabled: true, directKeySource: "opencode-provider-alibaba-token-plan" },
    disabled: { enabled: false, directKeySource: "codex", derivedFromProviderId: "codex" },
  };
  expect(
    modelLendingEligibility(definitions)
      .filter((entry) => entry.allowed)
      .map((entry) => entry.provider),
  ).toEqual([
    "codex",
    "claude",
    "opencode",
    "local",
    "proxy",
    "otherAccount",
    "moonshotApi",
    "namedLikeAccount",
    "kiro",
    "zenApi",
    "alibabaApi",
    "alibabaTokens",
  ]);
});

test("eligibility carries the saved provider name so clients do not show the opaque ID", () => {
  expect(
    modelLendingEligibility({
      "direct-key-1e04683a2a31b8d2c3e79a4b": {
        enabled: true,
        label: "Full - Exampleaccount1",
      },
    })[0],
  ).toMatchObject({
    provider: "direct-key-1e04683a2a31b8d2c3e79a4b",
    label: "Full - Exampleaccount1",
    allowed: true,
  });
});

test("new account restrictions deny persisted grants without deleting accounts or saved choices", () => {
  const home = mkdtempSync(path.join(os.tmpdir(), "amble-account-sharing-"));
  try {
    const definitions = {
      opaqueGithub: { enabled: true, cliAccountSource: "copilot" },
      opaqueKimi: { enabled: true, directKeySource: "kimi-coding" },
      ordinary: { enabled: true, directKeySource: "deepseek" },
    };
    const file = path.join(home, "model-lending.json");
    const before = JSON.stringify({
      version: 1,
      grant: Object.keys(definitions).map((provider) => ({ provider })),
      limits: {},
    });
    writeFileSync(file, before);
    const store = new ModelLendingStore(home, [], false, () =>
      modelLendingEligibility(definitions),
    );
    const service = new ModelLendingService(store, new ModelLendingDailyCounter(home), () => []);
    expect(service.grantedProviders()).toEqual(new Set(["ordinary"]));
    for (const provider of ["opaqueGithub", "opaqueKimi"]) {
      expect(() => service.admit("dev", provider, "guessed-model")).toThrow("REMOTE_MODEL_DENIED");
    }
    const release = service.admit("dev", "ordinary", "model");
    release();
    expect(service.get().grant).toHaveLength(3);
    expect(readFileSync(file, "utf8")).toBe(before);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("old grants remain removable but admission rechecks live policy and unsafe saves do not persist", () => {
  const home = mkdtempSync(path.join(os.tmpdir(), "amble-eligibility-"));
  try {
    const file = path.join(home, "model-lending.json");
    const old = JSON.stringify({
      version: 1,
      grant: [{ provider: "api" }, { provider: "codex" }],
      limits: {},
    });
    writeFileSync(file, old);
    let allowed = true;
    const store = new ModelLendingStore(home, [], true, () => [
      { provider: "api", allowed, reason: "Reviewed test profile" },
      { provider: "codex", allowed: false, reason: "Account access cannot be lent." },
    ]);
    const service = new ModelLendingService(store, new ModelLendingDailyCounter(home), () => []);
    expect(service.get().grant).toHaveLength(2);
    expect(service.grantedProviders()).toEqual(new Set(["api"]));
    expect(service.allows("codex", "any-name")).toBe(false);
    const release = service.admit("dev", "api", "model");
    allowed = false;
    expect(() => service.assertAuthorized("dev", "api", "model")).toThrow("REMOTE_MODEL_DENIED");
    expect(service.grantedProviders().size).toBe(0);
    expect(() => service.set({ grant: [{ provider: "api" }], limits: {} })).toThrow(
      "REMOTE_MODEL_DENIED",
    );
    expect(readFileSync(file, "utf8")).toBe(old);
    release();
    service.set({ grant: [], limits: {} });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("missing eligibility permits grants but still requires an owner grant for inference", () => {
  const home = mkdtempSync(path.join(os.tmpdir(), "amble-eligibility-"));
  try {
    const store = new ModelLendingStore(home, ["opencode", "local"], true);
    expect(store.get().grant).toEqual([{ provider: "opencode" }, { provider: "local" }]);
    const service = new ModelLendingService(store, new ModelLendingDailyCounter(home), () => []);
    expect(service.allows("new-source", "model")).toBe(false);
    service.set({ grant: [{ provider: "new-source" }], limits: {} });
    expect(service.allows("new-source", "model")).toBe(true);
    expect(service.grantedProviders()).toEqual(new Set(["new-source"]));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("migration excludes known account access and live reclassification revokes an uncertain grant", () => {
  const home = mkdtempSync(path.join(os.tmpdir(), "amble-eligibility-"));
  try {
    const definitions = {
      subscription: { enabled: true, cliAccountSource: "claude" },
      uncertain: { enabled: true, cliAccountSource: undefined as string | undefined },
    };
    const store = new ModelLendingStore(home, Object.keys(definitions), true, () =>
      modelLendingEligibility(definitions),
    );
    const service = new ModelLendingService(store, new ModelLendingDailyCounter(home), () => []);
    expect(service.get().grant).toEqual([{ provider: "uncertain" }]);
    const release = service.admit("dev", "uncertain", "model");
    definitions.uncertain.cliAccountSource = "codex";
    expect(service.allows("uncertain", "model")).toBe(false);
    expect(service.grantedProviders().size).toBe(0);
    expect(() => service.assertAuthorized("dev", "uncertain", "model")).toThrow(
      "REMOTE_MODEL_DENIED",
    );
    expect(service.get().grant).toEqual([{ provider: "uncertain" }]);
    release();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("metadata bounds do not truncate host enforcement", () => {
  const definitions = Object.fromEntries(
    Array.from({ length: 257 }, (_, index) => [
      String(index),
      { enabled: true, cliAccountSource: "codex" },
    ]),
  );
  expect(modelLendingEligibility(definitions).filter((entry) => !entry.allowed)).toHaveLength(257);
});

test.each([
  "kimi-coding",
  "opencode-provider-kimi-code-plan-global",
  "opencode-provider-kimi-code-plan-cn",
])(
  "Kimi Code source %s is local-only even for an Owner; generic Moonshot is unchanged",
  (source) => {
    expect(providerAccountSharingPolicy("opaque-alias", { directKeySource: source })).toBe(
      "local-only",
    );
    expect(
      modelLendingEligibility({ "opaque-alias": { enabled: true, directKeySource: source } })[0]
        .allowed,
    ).toBe(false);
    expect(
      providerAccountSharingPolicy(source, { directKeySource: "opencode-provider-moonshotai" }),
    ).toBe("lendable");
  },
);

test.each([
  "github-copilot",
  "opencode-go",
  "alibaba-coding-plan",
  "alibaba-coding-plan-cn",
  "zai-coding-plan",
  "zhipuai-coding-plan",
])(
  "known personal account service %s requires Owner sharing without blocking its wrapper",
  (service) => {
    expect(
      providerAccountSharingPolicy("opaque", {
        cliAccountSource: "opencode",
        cliAccountService: service,
      }),
    ).toBe("owner-only");
    expect(providerAccountSharingPolicy("opaque", { cliAccountSource: "opencode" })).toBe(
      "lendable",
    );
  },
);

test.each([
  "opencode-go",
  "opencode-provider-alibaba-coding-plan",
  "opencode-provider-alibaba-coding-plan-cn",
  "opencode-provider-zai-coding-plan",
  "opencode-provider-zhipuai-coding-plan",
])(
  "known subscription key source %s requires Owner sharing; ordinary API keys remain lendable",
  (source) => {
    expect(providerAccountSharingPolicy("opaque", { directKeySource: source })).toBe("owner-only");
    for (const directKeySource of [
      "codex",
      "claude",
      "deepseek",
      "zai",
      "opencode-zen",
      "opencode-provider-alibaba",
      "opencode-provider-alibaba-token-plan",
      "opencode-provider-zai",
      "opencode-provider-zhipuai",
      "minimax",
      "minimax-cn",
    ])
      expect(
        providerAccountSharingPolicy(source, {
          directKeySource,
          derivedFromProviderId: "opencode",
        }),
      ).toBe("lendable");
  },
);
