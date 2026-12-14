import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { botsStandingResources } from "../../../../i18n/resources/bots-standing";
import { BotComputerRules } from "./rules-editor";
import { forgetRulesDraft } from "./rules-model";
import type {
  BotComputerRulesPort,
  RulesCheckInput,
  RulesCheckResult,
  RulesPolicy,
  RulesPolicyInput,
  RulesSaveResult,
} from "./rules-model";

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  type Palette = typeof lightTheme;
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(lightTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) => {
      let value: unknown = { botsStanding: botsStandingResources.en };
      for (const part of key.split(".")) value = (value as Record<string, unknown>)?.[part];
      const text = typeof value === "string" ? value : key;
      return text.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) =>
        String(values[name] ?? name),
      );
    },
  }),
}));

const policy: RulesPolicy = {
  revision: 2,
  rules: [
    { effect: "deny", kinds: ["navigate", "interact"], pattern: "*.evil.example" },
    { effect: "allow", kinds: ["navigate"], pattern: "docs.example.com/guide/*" },
  ],
  defaultEffect: "deny",
  preview: true,
};

function fakePort(
  options: {
    load?: () => Promise<RulesPolicy | null>;
    save?: (policy: RulesPolicyInput, expected: number) => Promise<RulesSaveResult>;
    check?: (input: RulesCheckInput) => Promise<RulesCheckResult>;
  } = {},
) {
  const calls = {
    saves: [] as Array<[RulesPolicyInput, number]>,
    checks: [] as RulesCheckInput[],
  };
  const port: BotComputerRulesPort = {
    load: options.load ?? (async () => policy),
    save: async (input, expected) => {
      calls.saves.push([input, expected]);
      return options.save
        ? options.save(input, expected)
        : { status: "saved", policy: { ...input, revision: expected + 1 } };
    },
    check: async (input) => {
      calls.checks.push(input);
      return options.check
        ? options.check(input)
        : { effect: "allow", reason: "default", ruleIndex: null };
    },
  };
  return { port, calls };
}

async function mount(port: BotComputerRulesPort, width: number, dotId = "bot-1") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  forgetRulesDraft(dotId);
  await page.viewport(width, 1000);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<BotComputerRules dotId={dotId} port={port} active />));
  return {
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}
/** Site testing sits behind one row. */
const openSiteTests = () => page.getByRole("button", { name: /Try a site/ }).click();
const noOverflow = (width: number) =>
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
const text = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

test.each([1440, 390])("loads the saved rules and shows them in order (%ipx)", async (width) => {
  const { port } = fakePort();
  const view = await mount(port, width);
  try {
    await expect.element(page.getByLabelText("Rule 1 of 2")).toBeVisible();
    await expect.element(page.getByLabelText("Rule 2 of 2")).toBeVisible();
    await expect.element(page.getByLabelText("Site for rule 1")).toHaveValue("*.evil.example");
    await expect
      .element(page.getByTestId("rules-unmatched-deny"))
      .toHaveAttribute("aria-selected", "true");
    noOverflow(width);
  } finally {
    await view.unmount();
  }
});

test("an older computer says the rules are not available there, not that loading failed", async () => {
  const { port } = fakePort({
    load: async () => {
      throw new Error("BOT_COMPUTER_UNSUPPORTED");
    },
  });
  const view = await mount(port, 1440);
  try {
    await expect.element(page.getByTestId("rules-unsupported")).toBeVisible();
    expect(text("rules-unsupported")).toContain("Update Amble on it");
    expect(document.body.textContent).not.toContain("could not be loaded");
    expect(document.querySelector('[data-testid="rules-check-run"]')).toBeNull();
  } finally {
    await view.unmount();
  }
});

test("a failed load keeps its code and offers no check", async () => {
  const { port } = fakePort({
    load: async () => {
      throw new Error("BOT_COMPUTER_DENIED");
    },
  });
  const view = await mount(port, 390);
  try {
    await expect
      .element(page.getByText("Computer rules could not be loaded. BOT_COMPUTER_DENIED"))
      .toBeVisible();
    expect(document.querySelector('[data-testid="rules-check-run"]')).toBeNull();
  } finally {
    await view.unmount();
  }
});

test.each([1440, 390])(
  "a chat the computer never recorded says not set up and what to do, then loads on retry (%ipx)",
  async (width) => {
    let recorded = false;
    const { port } = fakePort({
      load: async () => {
        if (!recorded) throw new Error("BOT_COMPUTER_NOT_SET_UP");
        return policy;
      },
    });
    const view = await mount(port, width);
    try {
      const alert = page.getByRole("alert");
      await expect.element(alert).toHaveTextContent("Start a new chat with this Bot");
      await expect.element(alert).toHaveTextContent("BOT_COMPUTER_NOT_SET_UP");
      expect(document.body.textContent).not.toContain("could not be loaded");
      expect(document.querySelector('[data-testid="rules-check-run"]')).toBeNull();
      noOverflow(width);
      recorded = true;
      await page.getByRole("button", { name: "botsActions.tryAgain", exact: true }).click();
      await expect.element(page.getByLabelText("Rule 1 of 2")).toBeVisible();
    } finally {
      await view.unmount();
    }
  },
);

test.each([1440, 390])(
  "says the rules cover the Bot's computer actions, not ordinary browser tools (%ipx)",
  async (width) => {
    const { port } = fakePort();
    const view = await mount(port, width);
    try {
      await expect
        .element(page.getByText("Choose which sites this Bot's computer actions", { exact: false }))
        .toBeVisible();
      expect(document.body.textContent).toContain("Ordinary browser tools");
      noOverflow(width);
    } finally {
      await view.unmount();
    }
  },
);

test.each([1440, 390])(
  "Try a site: the host's answer names the deciding rule, and the saved rules are used (%ipx)",
  async (width) => {
    const { port, calls } = fakePort({
      check: async () => ({ effect: "deny", reason: "rule", ruleIndex: 0 }),
    });
    const view = await mount(port, width);
    try {
      await openSiteTests();
      await expect
        .element(page.getByTestId("rules-check-source"))
        .toHaveTextContent("Using the saved rules.");
      await page.getByLabelText("Site address").fill("login.evil.example/signin");
      await page.getByTestId("rules-check-run").click();
      await expect.element(page.getByTestId("rules-check-verdict")).toHaveTextContent("Blocked");
      expect(text("rules-check-why")).toBe("Rule 1 decides: *.evil.example");
      expect(calls.checks).toEqual([
        { kind: "navigate", url: "https://login.evil.example/signin" },
      ]);
      noOverflow(width);
    } finally {
      await view.unmount();
    }
  },
);

test("Try a site: default, not-an-address and failed are different answers", async () => {
  let next: RulesCheckResult | Error = { effect: "deny", reason: "default", ruleIndex: null };
  const { port } = fakePort({
    check: async () => {
      if (next instanceof Error) throw next;
      return next;
    },
  });
  const view = await mount(port, 1440);
  try {
    await openSiteTests();
    await page.getByLabelText("Site address").fill("other.org");
    await page.getByTestId("rules-check-run").click();
    await expect
      .element(page.getByTestId("rules-check-why"))
      .toHaveTextContent("No rule matches this site");
    next = { effect: "deny", reason: "unparseable_url", ruleIndex: null };
    await page.getByLabelText("Site address").fill("ftp://other.org");
    await page.getByTestId("rules-check-run").click();
    await expect
      .element(page.getByTestId("rules-check-why"))
      .toHaveTextContent("not a web address");
    next = new Error("BOT_COMPUTER_DENIED");
    await page.getByTestId("rules-check-run").click();
    await expect
      .element(page.getByTestId("rules-check-failed"))
      .toHaveTextContent("The check could not run (BOT_COMPUTER_DENIED).");
    expect(document.querySelector('[data-testid="rules-check-result"]')).toBeNull();
  } finally {
    await view.unmount();
  }
});

test("Try a site: an allowed action says it would still wait when the Owner asks first", async () => {
  const { port } = fakePort({
    check: async () => ({ effect: "allow", reason: "rule", ruleIndex: 1 }),
  });
  const view = await mount(port, 1440);
  try {
    await openSiteTests();
    await page.getByLabelText("Site address").fill("docs.example.com/guide/start");
    await page.getByTestId("rules-check-run").click();
    await expect.element(page.getByTestId("rules-check-verdict")).toHaveTextContent("Allowed");
    expect(text("rules-check-why")).toBe("Rule 2 decides: docs.example.com/guide/*");
    expect(text("rules-check-result")).toContain("wait for your approval");
  } finally {
    await view.unmount();
  }
});

test("Try a site: unsaved edits are checked as edits, and an invalid draft is not checked", async () => {
  const { port, calls } = fakePort();
  const view = await mount(port, 1440);
  try {
    await openSiteTests();
    await page.getByRole("button", { name: "Add a rule", exact: true }).click();
    // The new rule has no site yet, so the draft is invalid and nothing is sent.
    await expect
      .element(page.getByTestId("rules-check-source"))
      .toHaveTextContent("Fix the rules above");
    await page.getByLabelText("Site address").fill("a.example");
    expect(
      document.querySelector('[data-testid="rules-check-run"]')?.getAttribute("aria-disabled") ===
        "true" ||
        document.querySelector('[data-testid="rules-check-run"]')?.hasAttribute("disabled"),
    ).toBe(true);
    await page.getByLabelText("Site for rule 3").fill("a.example");
    await expect
      .element(page.getByTestId("rules-check-source"))
      .toHaveTextContent("Using your unsaved edits.");
    await page.getByTestId("rules-check-run").click();
    await expect.element(page.getByTestId("rules-check-verdict")).toBeVisible();
    expect(calls.checks).toHaveLength(1);
    expect(calls.checks[0]!.policy?.rules.map((rule) => rule.pattern)).toEqual([
      "*.evil.example",
      "docs.example.com/guide/*",
      "a.example",
    ]);
    // Editing again makes the shown answer stale, so it is removed rather than left to mislead.
    await page.getByLabelText("Site for rule 3").fill("b.example");
    expect(document.querySelector('[data-testid="rules-check-result"]')).toBeNull();
  } finally {
    await view.unmount();
  }
});

test.each([1440, 390])(
  "saving: saved, waiting for the Owner's approval, and conflict (%ipx)",
  async (width) => {
    const outcomes: RulesSaveResult[] = [
      { status: "awaiting_owner_approval", approvalId: "approval-1" },
      { status: "conflict", revision: 9 },
      { status: "saved", policy: { ...policy, revision: 3, preview: false } },
    ];
    const { port, calls } = fakePort({ save: async () => outcomes.shift()! });
    const view = await mount(port, width);
    try {
      await page.getByRole("switch", { name: "Ask me before each action", exact: true }).click();
      await page.getByRole("button", { name: "Save rules", exact: true }).click();
      await expect.element(page.getByText("This loosens the rules, so it waits")).toBeVisible();
      await page.getByRole("button", { name: "Save rules", exact: true }).click();
      await expect.element(page.getByText("These rules changed somewhere else")).toBeVisible();
      await page.getByRole("button", { name: "Save rules", exact: true }).click();
      await expect.element(page.getByText("Computer rules saved.")).toBeVisible();
      expect(calls.saves.map(([, expected]) => expected)).toEqual([2, 2, 2]);
      expect(calls.saves[0]![0]).toMatchObject({ defaultEffect: "deny" });
      expect(calls.saves[0]![0].preview).toBeUndefined();
      noOverflow(width);
    } finally {
      await view.unmount();
    }
  },
);

test("a save that fails keeps the edits and says which code failed", async () => {
  const { port } = fakePort({
    save: async () => {
      throw new Error("BOT_COMPUTER_DENIED");
    },
  });
  const view = await mount(port, 1440);
  try {
    await page.getByRole("button", { name: "Remove rule 2", exact: true }).click();
    await page.getByRole("button", { name: "Save rules", exact: true }).click();
    await expect
      .element(page.getByText("Computer rules could not be saved.", { exact: false }))
      .toBeVisible();
    await expect.element(page.getByLabelText("Rule 1 of 1")).toBeVisible();
  } finally {
    await view.unmount();
  }
});

test("long site names stay inside the panel", async () => {
  const long = `${"very-long-subdomain-".repeat(8)}example.com/${"deeply/".repeat(10)}*`;
  const { port } = fakePort({
    load: async () => ({
      revision: 1,
      rules: [{ effect: "allow", kinds: ["navigate"], pattern: long.slice(0, 290) }],
    }),
  });
  const view = await mount(port, 390);
  try {
    await expect.element(page.getByLabelText("Rule 1 of 1")).toBeVisible();
    noOverflow(390);
  } finally {
    await view.unmount();
  }
});

test.each([1440, 390])("What if lists each control for one action (%ipx)", async (width) => {
  const asked: unknown[] = [];
  const { port } = fakePort();
  const view = await mount(
    {
      ...port,
      whatIf: async (input) => {
        asked.push(input);
        return {
          verdict: "blocked",
          kind: "other",
          steps: [
            { control: "rules", result: "stops", ruleIndex: 0 },
            { control: "ask_first", result: "not_reached" },
          ],
        };
      },
    },
    width,
  );
  try {
    await openSiteTests();
    await page.getByTestId("what-if-address").fill("login.evil.example");
    await page.getByTestId("what-if-run").click();
    await expect
      .element(page.getByTestId("what-if-rules"))
      .toHaveTextContent("Your site rules: Stops it (Rule 1)");
    expect(text("what-if-ask_first")).toContain("Not reached");
    expect(asked).toMatchObject([{ step: "navigate" }]);
    // A changed question drops the earlier answer.
    await page.getByTestId("what-if-address").fill("other.example");
    expect(document.querySelector('[data-testid="what-if-answer"]')).toBeNull();
    noOverflow(width);
  } finally {
    await view.unmount();
  }
});
