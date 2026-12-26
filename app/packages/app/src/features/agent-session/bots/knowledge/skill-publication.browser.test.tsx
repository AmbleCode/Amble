import React, { act, useState } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";

// Public review entries import host navigation; this fixture never navigates.
vi.mock("expo-router", () => {
  const unexpectedNavigation = () => {
    throw new Error("Review browser fixture must not navigate");
  };
  const router = {
    push: unexpectedNavigation,
    replace: unexpectedNavigation,
    dismissTo: unexpectedNavigation,
    back: unexpectedNavigation,
  };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => "/",
  };
});
import type {
  BotLearningRequest,
  BotLearningResult,
  BotSkillPublicationPreview,
} from "@getpaseo/protocol/bot-learning";
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import { BotsSkillPublication } from "./skill-publication";

const appearance = vi.hoisted(() => ({ mode: "light" }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => (key === "common.actions.close" ? "Close" : key) }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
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
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
const proposal: BotLearningProposal = {
  id: "proposal",
  requestId: "request",
  digest: "a".repeat(64),
  kind: "skill",
  title: "Evidence review",
  content: "Approved SKILL.md instruction text",
  captureIds: ["capture"],
  origin: {
    agentId: "agent",
    dotId: "dot",
    bindingRevision: 1,
    pageBindingRevision: 1,
    enrollmentId: "enrollment",
    createdAt: 1,
    method: "agent-reported",
  },
  decision: "approved",
  decidedAt: 1,
  memoryId: null,
  appliedSkill: null,
};
const reviewed: BotSkillPublicationPreview = {
  proposalId: proposal.id,
  proposalDigest: proposal.digest,
  name: proposal.title,
  files: [
    { path: "SKILL.md", content: proposal.content, digest: "c".repeat(64) },
    {
      path: "references/guide.md",
      content: "Reviewed companion guidance with its exact bytes.\n",
      digest: "d".repeat(64),
    },
  ],
  bundleDigest: "b".repeat(64),
};
const target = {
  serverId: "host",
  agentId: "agent",
  workspaceId: "workspace",
  draftId: "draft",
  dotId: "dot",
};
test.each([
  [1440, "light"],
  [390, "dark"],
  [320, "dark"],
] as const)(
  "reviewed skill bundle shows all bytes before owner publication at %ipx %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    let fail = true;
    const request = vi.fn(
      async (_server: string, input: BotLearningRequest): Promise<BotLearningResult> => {
        if (input.action === "preview_publication")
          return { type: "publication-preview", preview: reviewed };
        if (fail) throw Error("offline diagnostic content must not leak");
        return {
          type: "published",
          skill: {
            id: "skill",
            dotId: "dot",
            proposalId: proposal.id,
            proposalDigest: proposal.digest,
            name: proposal.title,
            content: proposal.content,
            files: reviewed.files.slice(1),
            digest: reviewed.bundleDigest,
            publishedAt: 1,
            withdrawn: false,
          },
        };
      },
    );
    const confirm = vi.fn(async () => true),
      notify = vi.fn();
    function Fixture() {
      const [ports] = useState(() => ({ learning: { request, supports: () => true }, confirm }));
      return (
        <BotsSkillPublication
          proposal={proposal}
          target={target}
          ports={ports}
          disabled={false}
          notify={notify}
        />
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    try {
      await act(async () => root.render(<Fixture />));
      await click("Publish reviewed skill");
      const publish = page.getByRole("button", { name: "Publish reviewed bundle", exact: true });
      await expect.element(publish).toBeDisabled();
      const input = page.getByRole("textbox", {
        name: "Optional companion files (JSON)",
        exact: true,
      });
      const draft = JSON.stringify([
        { path: "references/guide.md", content: reviewed.files[1]!.content },
      ]);
      await input.fill(draft);
      await click("Review publication files");
      await expect.element(page.getByText(proposal.content, { exact: true })).toBeVisible();
      await expect
        .element(page.getByText(reviewed.files[1]!.content.trim(), { exact: true }))
        .toBeVisible();
      await expect.element(page.getByText("references/guide.md", { exact: true })).toBeVisible();
      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenNthCalledWith(1, "host", {
        action: "preview_publication",
        agentId: "agent",
        proposalId: proposal.id,
        expectedDigest: proposal.digest,
        files: JSON.parse(draft),
      });
      expect(confirm).not.toHaveBeenCalled();
      await expect
        .poll(() => {
          const bounds = publish.element().getBoundingClientRect();
          return (
            bounds.top >= 0 &&
            bounds.bottom <= innerHeight + 1 &&
            bounds.left >= 0 &&
            bounds.right <= innerWidth + 1
          );
        })
        .toBe(true);
      await page.screenshot();
      const companion = page.getByText("references/guide.md", { exact: true });
      companion.element().scrollIntoView({ block: "center" });
      await expect
        .poll(() => {
          const bounds = companion.element().getBoundingClientRect();
          return bounds.top >= 0 && bounds.bottom <= innerHeight;
        })
        .toBe(true);
      await page.screenshot();
      await publish.click();
      await expect.element(page.getByRole("alert")).toHaveTextContent("BOT_LEARNING_UNAVAILABLE");
      await expect.element(input).toHaveValue(draft);
      const failed = request.mock.calls.at(-1)![1];
      await page.getByRole("button", { name: "Close", exact: true }).first().click();
      await expect.poll(() => publish.query()).toBeNull();
      await click("Publish reviewed skill");
      await expect.element(input).toHaveValue(draft);
      fail = false;
      await publish.click();
      await expect
        .element(page.getByText("Published. This exact bundle is immutable.", { exact: true }))
        .toBeVisible();
      expect(request.mock.calls.at(-1)![1]).toEqual(failed);
      expect(confirm).toHaveBeenCalledTimes(2);
      await expect.element(publish).toBeDisabled();
      await page.getByRole("button", { name: "Close", exact: true }).first().click();
      await expect.poll(() => publish.query()).toBeNull();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
