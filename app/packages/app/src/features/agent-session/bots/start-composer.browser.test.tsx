import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { CommandCenterProvider } from "@/command-center/provider";
import { BotsStartComposer } from "./start-composer";
import { DotsWorkspace } from "./workspace";
import type { DotsWorkspaceActions } from "./dot-home";
import { emptyDotsData, type Dot } from "./model";
import type { DotsSnapshot } from "./repository";
import { i18n as testI18n } from "@/i18n/i18next";

// The test base does not initialise i18next as a side effect, so the real translated UI needs it.
void testI18n;

const query = vi.hoisted(() => ({
  error: undefined as Error | undefined,
  refetch: vi.fn(async () => {}),
}));
// Control the query/execution boundaries while exercising the production notice and recovery control.
vi.mock("@/data/query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/query")>()),
  useFetchQuery: () => ({
    isSuccess: false,
    isError: !!query.error,
    error: query.error,
    refetch: query.refetch,
  }),
}));
vi.mock("@/screens/new-workspace-screen", () => ({
  NewWorkspaceScreen: () => <span>Canonical execution boundary</span>,
}));

const diagnosticDot: Dot = {
  id: "writer",
  name: "Writer",
  instructions: "",
  composerDraftId: "retained-draft",
  spaceId: null,
};
const diagnosticSnapshot: DotsSnapshot = {
  ready: true,
  code: null,
  status: "saved",
  data: { ...emptyDotsData(), dots: [diagnosticDot], selectedDotId: diagnosticDot.id },
};
const diagnosticNoop = () => {};
const diagnosticGetSnapshot = () => diagnosticSnapshot;
const diagnosticChange = () => true;
const diagnosticSaveBots = async () => {};
const diagnosticIsCurrent = () => true;

function DiagnosticComposerFixture() {
  return (
    <BotsStartComposer
      dot={diagnosticDot}
      page={null}
      header={null}
      disabled={false}
      available
      prepareChat={diagnosticNoop}
      getSnapshot={diagnosticGetSnapshot}
      change={diagnosticChange}
      saveSong={diagnosticSaveBots}
      onDestination={diagnosticNoop}
      isCurrent={diagnosticIsCurrent}
      onChangeText={diagnosticNoop}
    />
  );
}

test.each([
  [false, undefined, "models"],
  [true, "DOTS_PROFILE_UNAVAILABLE", "models"],
  [true, "SONG_CREATION_HOST_LINK_REQUIRED", "spaces"],
] as const)(
  "recovery opens %s/%s settings without retrying or dispatching",
  async (available, code, group) => {
    await page.viewport(390, 844);
    query.error = code ? Error(code) : undefined;
    query.refetch.mockClear();
    const dot: Dot = {
      id: "writer",
      name: "Writer",
      instructions: "Keep these instructions",
      composerDraftId: "retained-draft",
      spaceId: null,
    };
    const snapshot: DotsSnapshot = {
      ready: true,
      code: null,
      status: "saved",
      data: {
        ...emptyDotsData(),
        dots: [dot],
        selectedDotId: dot.id,
        tasks: { writer: "Retained task" },
        taskSources: { writer: "https://example.com/source" },
      },
    };
    const before = structuredClone(snapshot.data);
    const prepare = vi.fn();
    const open = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const actions: DotsWorkspaceActions = {
      change: () => true,
      createId: () => "unused",
      confirm: async () => false,
      prepareChat: prepare,
      renderModelPicker: () => <span>Model settings controls</span>,
      renderComposer: (_dot, _page, _header, _changeText, context) => (
        <BotsStartComposer
          dot={dot}
          page={null}
          header={null}
          disabled={false}
          available={available}
          prepareChat={prepare}
          getSnapshot={() => snapshot}
          change={() => true}
          saveSong={async () => {}}
          onDestination={vi.fn()}
          isCurrent={() => true}
          onChangeText={vi.fn()}
          onOpenSettings={(requested) => {
            open(requested);
            context?.openSettings(requested);
          }}
        />
      ),
    };
    const noop = () => {};
    try {
      await act(async () =>
        root.render(
          <CommandCenterProvider>
            <DotsWorkspace
              snapshot={snapshot}
              actions={actions}
              retry={noop}
              copyBackup={noop}
              reloadSaved={noop}
            />
          </CommandCenterProvider>,
        ),
      );
      // With no selected conversation the workspace opens on the Bots overview; open the bot.
      await page.getByRole("button", { name: "Open bot: Writer", exact: true }).click();
      await page.getByRole("button", { name: "Open specialist settings", exact: true }).click();
      expect(open).toHaveBeenCalledExactlyOnceWith(group);
      await expect
        .element(page.getByTestId(`song-settings-${group}-toggle`))
        .toHaveAttribute("aria-expanded", "true");
      if (group === "models")
        await expect
          .element(page.getByText("Model settings controls", { exact: true }))
          .toBeVisible();
      expect(prepare).not.toHaveBeenCalled();
      expect(query.refetch).not.toHaveBeenCalled();
      expect(snapshot.data).toEqual(before);
      await page.getByRole("button", { name: "Done", exact: true }).click();
      if (code) {
        await page.getByRole("button", { name: "Retry composer", exact: true }).click();
        expect(query.refetch).toHaveBeenCalledOnce();
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("an unknown composer failure keeps the diagnostic code visible", async () => {
  query.error = Error("DOTS_CONTEXT_TARGET_CHANGED");
  query.refetch.mockClear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<DiagnosticComposerFixture />));
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Could not load the composer. Your task is saved. DOTS_COMPOSER_UNAVAILABLE (DOTS_CONTEXT_TARGET_CHANGED)",
      );
    expect(query.refetch).not.toHaveBeenCalled();
  } finally {
    query.error = undefined;
    await act(async () => root.unmount());
    container.remove();
  }
});
