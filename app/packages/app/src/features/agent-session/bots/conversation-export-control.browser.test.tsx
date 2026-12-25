import React, { act } from "react";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { BotPageReview } from "@getpaseo/protocol/bot-pages";
import { BotsConversationExportControl } from "./conversation-export-control";
import { createBotsConversationExport } from "./conversation-export";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { i18n as testI18n } from "@/i18n/i18next";
import { emptyDotsData, type DotChat, type DotsData } from "./model";

void testI18n;

const chat: DotChat = {
  dotId: "writer",
  draftId: "draft",
  pageId: null,
  title: "Conversation",
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
};
const review: BotPageReview = {
  id: "review",
  requestId: "request",
  digest: "a".repeat(64),
  draft: { spaceId: "remote", title: "Proposal", content: "Content", parentId: null },
  source: { kind: "conversation-export", agentId: "agent" },
  createdAt: 1,
  decision: "pending",
  pageId: null,
  savedRevision: null,
  deleted: false,
};
function data(): DotsData {
  return {
    ...emptyDotsData(),
    selectedDotId: "writer",
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: "notes" }],
    chats: [chat],
    spaces: [
      {
        id: "notes",
        name: "Research notes",
        description: "",
        hostBinding: { serverId: "host", spaceId: "remote" },
      },
    ],
  };
}

test.each([1440, 390])(
  "actual export control prepares a proposal once and opens its existing Space at %s",
  async (width) => {
    await page.viewport(width, 900);
    const source = data();
    let resolve!: (value: BotPageReview) => void;
    const result = new Promise<BotPageReview>((done) => {
      resolve = done;
    });
    const exportConversation = vi.fn(() => result);
    const selectSpace = vi.fn();
    const manageSpaces = vi.fn();
    const openLibrary = vi.fn();
    const model = createBotsConversationExport({
      getData: () => source,
      isCurrent: () => true,
      online: () => true,
      supports: () => true,
      save: async () => {},
      exportConversation,
    });
    function Fixture() {
      return (
        <>
          <BotsConversationExportControl
            model={model}
            chat={chat}
            computerName="Main PC"
            active
            part="action"
            manageSpaces={manageSpaces}
            selectSpace={selectSpace}
            openLibrary={openLibrary}
          />
          <BotsConversationExportControl
            model={model}
            chat={chat}
            computerName="Main PC"
            active
            part="notice"
            manageSpaces={manageSpaces}
            selectSpace={selectSpace}
            openLibrary={openLibrary}
          />
        </>
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <BottomSheetModalProvider>
            <Fixture />
          </BottomSheetModalProvider>,
        ),
      );
      await page.getByRole("button", { name: "Save to Space", exact: true }).click();
      expect(exportConversation).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Prepare page review", exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: "Preparing…", exact: true }))
        .toBeDisabled();
      expect(exportConversation).toHaveBeenCalledExactlyOnceWith(chat, "notes");
      await act(async () => resolve(review));
      await expect
        .element(page.getByText("Page proposal ready in Research notes", { exact: true }))
        .toBeVisible();
      expect(document.body.textContent).toContain("Approve it under Review proposed pages.");
      expect(document.body.textContent).not.toContain("Page saved");
      await page.getByRole("button", { name: "Open Space", exact: true }).click();
      expect(selectSpace).toHaveBeenCalledExactlyOnceWith("notes");
      expect(exportConversation).toHaveBeenCalledTimes(1);
      await page.screenshot({
        path: `../../../../../../../output/bot-discovery-20261022/proposal-${width}.png`,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each(["no-spaces", "offline", "unsupported"])(
  "export setup gives a truthful %s state without dispatch",
  async (state) => {
    await page.viewport(390, 844);
    const source = data();
    if (state === "no-spaces") source.dots[0].authorizedSpaceIds = [];
    const exportConversation = vi.fn(async () => review);
    const manageSpaces = vi.fn();
    const openLibrary = vi.fn();
    const model = createBotsConversationExport({
      getData: () => source,
      isCurrent: () => true,
      online: () => state !== "offline",
      supports: () => state !== "unsupported",
      save: async () => {},
      exportConversation,
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <BottomSheetModalProvider>
            <BotsConversationExportControl
              model={model}
              chat={chat}
              computerName="Main PC"
              active
              part="action"
              manageSpaces={manageSpaces}
              selectSpace={vi.fn()}
              openLibrary={openLibrary}
            />
          </BottomSheetModalProvider>,
        ),
      );
      await page.getByRole("button", { name: "Save to Space", exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: "Prepare page review", exact: true }))
        .toBeDisabled();
      if (state === "no-spaces") {
        await expect
          .element(page.getByText("No allowed Space is linked to Main PC", { exact: true }))
          .toBeVisible();
        await page.getByRole("button", { name: "Manage Spaces", exact: true }).click();
        expect(manageSpaces).toHaveBeenCalledOnce();
      } else {
        expect(document.body.textContent).toContain(
          state === "offline" ? "Main PC is offline" : "Main PC does not support Bots pages",
        );
        if (state === "offline") {
          expect(document.body.textContent).toContain(
            "Reconnect Main PC in Library, then return here.",
          );
          await page.getByRole("button", { name: "Open Library", exact: true }).click();
          expect(openLibrary).toHaveBeenCalledOnce();
        }
      }
      expect(exportConversation).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each(["prepare", "open-space"] as const)(
  "retained conversation activity fences delayed %s after saving",
  async (operation) => {
    await page.viewport(390, 844);
    const source = data();
    let resolveSave!: () => void;
    const saved = new Promise<void>((resolve) => {
      resolveSave = resolve;
    });
    const save = vi.fn(async () => {});
    if (operation === "prepare") save.mockImplementation(() => saved);
    else save.mockImplementationOnce(async () => {}).mockImplementation(() => saved);
    const exportConversation = vi.fn(async () => review);
    const selectSpace = vi.fn();
    const manageSpaces = vi.fn();
    const openLibrary = vi.fn();
    const model = createBotsConversationExport({
      getData: () => source,
      isCurrent: () => true,
      online: () => true,
      supports: () => true,
      save,
      exportConversation,
    });
    function Fixture({ visible }: { visible: boolean }) {
      return (
        <RetainedPanelActivity active={visible}>
          <BotsConversationExportControl
            model={model}
            chat={chat}
            computerName="Main PC"
            active
            part="action"
            manageSpaces={manageSpaces}
            selectSpace={selectSpace}
            openLibrary={openLibrary}
          />
          <BotsConversationExportControl
            model={model}
            chat={chat}
            computerName="Main PC"
            active
            part="notice"
            manageSpaces={manageSpaces}
            selectSpace={selectSpace}
            openLibrary={openLibrary}
          />
        </RetainedPanelActivity>
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <BottomSheetModalProvider>
            <Fixture visible />
          </BottomSheetModalProvider>,
        ),
      );
      await page.getByRole("button", { name: "Save to Space", exact: true }).click();
      await page.getByRole("button", { name: "Prepare page review", exact: true }).click();
      if (operation === "open-space") {
        await expect
          .element(page.getByText("Page proposal ready in Research notes", { exact: true }))
          .toBeVisible();
        await page.getByRole("button", { name: "Open Space", exact: true }).click();
      }
      await act(async () =>
        root.render(
          <BottomSheetModalProvider>
            <Fixture visible={false} />
          </BottomSheetModalProvider>,
        ),
      );
      await act(async () => resolveSave());
      expect(exportConversation).toHaveBeenCalledTimes(operation === "prepare" ? 0 : 1);
      expect(selectSpace).not.toHaveBeenCalled();
      expect(model.view(chat).form?.phase).not.toBe("pending");
      expect(model.view(chat).form?.openingSpace).toBe(false);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
