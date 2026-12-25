import { useCallback } from "react";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { AgentSkillCatalogDetail, AgentSkillCatalogItem } from "@amble/protocol/messages";
import { SkillCatalogSection } from "./catalog";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";

vi.mock("expo-asset", () => ({ Asset: { fromModule: (uri: string) => ({ uri }) } }));
// Vitest has no Worklets transform for Reanimated, so the shipped switch cannot
// animate here. Other settings browser suites likewise substitute the control;
// this stub keeps the same role, checked state and toggle intent.
vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    onValueChange,
    accessibilityLabel,
    testID,
    disabled,
  }: {
    value: boolean;
    onValueChange?(value: boolean): void;
    accessibilityLabel?: string;
    testID?: string;
    disabled?: boolean;
  }) => {
    const toggle = useCallback(() => onValueChange?.(!value), [onValueChange, value]);
    return (
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={accessibilityLabel}
        data-testid={testID}
        disabled={disabled}
        onClick={toggle}
      />
    );
  },
}));
// The catalog editor and the marketplace install review are exercised here; the
// real import form keeps its theme/review/transport contract in
// setup-import/section.browser.test.tsx. The model is real so the marketplace
// drives the same reviewed draft; only the host port is a recording fake.
vi.mock("@/features/knowledge-and-memory/setup-import", async () => {
  const { openSetupImport } = await import("@/features/knowledge-and-memory/setup-import/model");
  return {
    openSetupImport,
    useSetupImportHost: () => ({
      available: state.installAvailable,
      port: state.port,
      projects: state.projects,
      client: null,
      targetsSupported: true,
    }),
    SetupImportHostSection: ({ seed }: { seed?: { namespace?: string } | null }) => (
      <div data-testid="setup-import-stub">
        {seed?.namespace ? `open:${seed.namespace}` : "closed"}
      </div>
    ),
  };
});

const state = vi.hoisted(() => ({
  connected: true,
  supported: true,
  projectSupported: true,
  canManage: true,
  clientEpoch: 0,
  installAvailable: true,
  projects: [{ id: "project", name: "Site" }],
  port: {
    preview: vi.fn(
      async (request: {
        namespace: string;
        source: string;
        targets?: string[];
        files: { path: string; content: string }[];
      }) => {
        const targets = request.targets?.length ? request.targets : ["agents"];
        const destinations = targets.map((target) => `.${target}/skills/${request.namespace}`);
        const files = [];
        for (const destination of destinations) {
          for (const file of request.files) {
            files.push({
              path: `${destination}/${file.path}`,
              content: file.content,
              previousContent: null,
              status: "new" as const,
            });
          }
        }
        return {
          revision: "a".repeat(64),
          destination: destinations.join(", "),
          source: request.source,
          files,
        };
      },
    ),
    apply: vi.fn(async () => ({
      status: "imported" as const,
      files: [{ path: "SKILL.md", status: "imported" as const }],
    })),
  },
  rows: [
    {
      id: "codex:custom",
      name: "custom",
      description: "Custom help",
      source: "user" as const,
      scope: "computer" as const,
      providers: ["Codex"],
      installed: true,
      editable: true,
      removable: true,
      revision: "old",
    },
    {
      id: "amble:managed",
      name: "managed",
      description: "Bundled help",
      source: "amble" as const,
      scope: "computer" as const,
      providers: ["Supported agents"],
      installed: false,
      editable: false,
      removable: false,
      revision: "bundle",
    },
  ] as AgentSkillCatalogItem[],
  read: vi.fn(
    async (id: string, _projectId?: string): Promise<AgentSkillCatalogDetail> => ({
      id,
      name: id.split(":")[1],
      description: "Custom help",
      source: "user" as const,
      scope: "computer" as const,
      providers: ["Codex"],
      installed: true,
      editable: true,
      removable: true,
      revision: "old",
      content: "Original instructions",
      files: ["references/guide.md"],
    }),
  ),
  save: vi.fn(),
  remove: vi.fn(),
  refetch: vi.fn(async () => undefined),
  confirm: vi.fn(async () => true),
}));

vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const t = (key: string, values?: Record<string, string>) => {
    const message = key
      .split(".")
      .reduce<unknown>(
        (value, part) =>
          value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined,
        en,
      );
    if (typeof message !== "string") return key;
    return message.replace(/\{\{(\w+)\}\}/gu, (_, name: string) => values?.[name] ?? "");
  };
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({ t }),
  };
});
vi.mock("@/runtime/host-runtime", async () => {
  const client = {
    listAgentSkillCatalog: async () => state.rows,
    readAgentSkillCatalogEntry: state.read,
    saveAgentSkillCatalogEntry: state.save,
    removeAgentSkillCatalogEntry: state.remove,
  };
  return {
    ...(await import("../../test-stubs/host-runtime")),
    useHostRuntimeClient: () => {
      if (!state.connected) return null;
      return state.clientEpoch > 0 ? { ...client } : client;
    },
    useHostRuntimeIsConnected: () => state.connected,
  };
});
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: (_serverId: string, feature: string) =>
    feature === "projectSkillCatalog" ? state.projectSupported : state.supported,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (value: unknown) => unknown) =>
    select({
      sessions: { host: { serverInfo: { permissions: state.canManage ? ["daemon.manage"] : [] } } },
    }),
}));
vi.mock("@/data/query", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFetchQuery: () => ({
    data: state.rows,
    isLoading: false,
    error: null,
    refetch: state.refetch,
  }),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: state.confirm }));
vi.mock("./use-agent-skills", () => ({
  useAgentSkills: () => ({ status: null, saveSelection: vi.fn(), refresh: vi.fn() }),
}));

beforeEach(() => {
  state.rows.length = 2;
  state.connected = true;
  state.supported = true;
  state.projectSupported = true;
  state.canManage = true;
  state.clientEpoch = 0;
  state.installAvailable = true;
  state.port.preview.mockClear();
  state.port.apply.mockClear();
  state.read.mockReset();
  state.read.mockImplementation(async (id: string) => ({
    id,
    name: id.split(":")[1],
    description: "Custom help",
    source: "user" as const,
    scope: "computer" as const,
    providers: ["Codex"],
    installed: true,
    editable: true,
    removable: true,
    revision: "old",
    content: "Original instructions",
    files: ["references/guide.md"],
  }));
  state.save.mockReset();
  state.remove.mockReset();
  state.refetch.mockClear();
  state.confirm.mockClear();
});
afterEach(cleanup);

test("a hidden catalog retains its unsaved editor and does not reload it on return", async () => {
  const fixture = (visible: boolean) => (
    <PanelVisibilityProvider visible={visible}>
      <SkillCatalogSection serverId="host" computerName="Example PC" />
    </PanelVisibilityProvider>
  );
  const view = render(fixture(true));
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-edit")).toBeTruthy());
  fireEvent.click(view.getByTestId("skill-catalog-edit"));
  fireEvent.change(view.getByTestId("skill-catalog-editor"), {
    target: { value: "Keep this draft" },
  });
  view.rerender(fixture(false));
  view.rerender(fixture(true));
  expect((view.getByTestId("skill-catalog-editor") as HTMLTextAreaElement).value).toBe(
    "Keep this draft",
  );
  expect(state.read).toHaveBeenCalledOnce();
});

test("shows the selected skill, preserves an unsaved draft, and sends the exact revision", async () => {
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-instructions")).toBeTruthy());
  expect(view.getByText("Related files: references/guide.md")).toBeTruthy();
  fireEvent.click(view.getByTestId("skill-catalog-edit"));
  fireEvent.change(view.getByTestId("skill-catalog-editor"), {
    target: { value: "Revised instructions" },
  });
  fireEvent.click(view.getByTestId("skill-catalog-row-amble:managed"));
  expect(view.getByTestId("skill-catalog-editor")).toBeTruthy();
  expect(state.read).toHaveBeenCalledTimes(1);
  state.save.mockResolvedValue({
    status: "saved",
    detail: {
      ...(await state.read("codex:custom")),
      content: "Revised instructions",
      revision: "new",
    },
  });
  fireEvent.click(view.getByTestId("skill-catalog-save"));
  await waitFor(() =>
    expect(state.save).toHaveBeenCalledWith(
      "codex:custom",
      "Revised instructions",
      "old",
      undefined,
    ),
  );
});

test("searches skill metadata and filters providers without losing the selected draft", async () => {
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-instructions")).toBeTruthy());
  fireEvent.click(view.getByTestId("skill-catalog-edit"));
  fireEvent.change(view.getByTestId("skill-catalog-editor"), {
    target: { value: "Keep this draft" },
  });

  fireEvent.click(view.getByTestId("skill-catalog-provider-filter"));
  fireEvent.click(await view.findByTestId("skill-catalog-filter-Supported agents"));
  expect(view.queryByTestId("skill-catalog-row-codex:custom")).toBeNull();
  expect(view.getByTestId("skill-catalog-row-amble:managed")).toBeTruthy();
  expect(view.getByTestId("skill-catalog-count").textContent).toBe("1 of 2 skills");
  expect((view.getByTestId("skill-catalog-editor") as HTMLTextAreaElement).value).toBe(
    "Keep this draft",
  );

  fireEvent.change(view.getByTestId("skill-catalog-search"), {
    target: { value: "Custom help" },
  });
  expect(view.getByTestId("skill-catalog-empty").textContent).toBe(
    "No skills match these filters.",
  );
  expect(view.getByTestId("skill-catalog-count").textContent).toBe("0 of 2 skills");
  expect(view.getByTestId("skill-catalog-editor")).toBeTruthy();

  fireEvent.click(view.getByTestId("skill-catalog-reset-filters"));
  expect(view.getByTestId("skill-catalog-row-codex:custom")).toBeTruthy();
  expect(view.getByTestId("skill-catalog-count").textContent).toBe("2 of 2 skills");
  expect((view.getByTestId("skill-catalog-editor") as HTMLTextAreaElement).value).toBe(
    "Keep this draft",
  );

  fireEvent.change(view.getByTestId("skill-catalog-search"), {
    target: { value: "Codex" },
  });
  expect(view.getByTestId("skill-catalog-row-codex:custom")).toBeTruthy();
  expect(view.queryByTestId("skill-catalog-row-amble:managed")).toBeNull();
});

test("keeps an unsaved skill draft through disconnect and reconnect", async () => {
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-instructions")).toBeTruthy());
  fireEvent.click(view.getByTestId("skill-catalog-edit"));
  fireEvent.change(view.getByTestId("skill-catalog-editor"), {
    target: { value: "Unsaved reconnect draft" },
  });
  state.connected = false;
  view.rerender(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  expect(
    view.getByText(
      "This computer is offline. Your unsaved skill draft will return when it reconnects.",
    ),
  ).toBeTruthy();
  expect(state.save).not.toHaveBeenCalled();
  state.connected = true;
  state.clientEpoch = 1;
  view.rerender(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  expect((view.getByTestId("skill-catalog-editor") as HTMLTextAreaElement).value).toBe(
    "Unsaved reconnect draft",
  );
  expect(state.read).toHaveBeenCalledTimes(1);
});

test("does not request host-wide skill content for a project-scoped developer", () => {
  state.canManage = false;
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  expect(
    view.getByText("Only people with Full Access can browse its host-wide skills."),
  ).toBeTruthy();
  expect(view.queryByTestId("skill-catalog-row-codex:custom")).toBeNull();
  expect(state.read).not.toHaveBeenCalled();
});

test("older hosts keep the computer-wide catalog explanation", () => {
  state.projectSupported = false;
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  expect(
    view.getByText(
      "Installed and bundled skills on Example PC. Project skill folders are outside this computer-wide view.",
    ),
  ).toBeTruthy();
  expect(view.getByTestId("skill-catalog-row-codex:custom")).toBeTruthy();
});

test("conflicting saves retain the draft and offer a reload action", async () => {
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-instructions")).toBeTruthy());
  fireEvent.click(view.getByTestId("skill-catalog-edit"));
  fireEvent.change(view.getByTestId("skill-catalog-editor"), {
    target: { value: "Draft to keep" },
  });
  state.save.mockResolvedValue({ status: "conflict", detail: null });
  fireEvent.click(view.getByTestId("skill-catalog-save"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-reload")).toBeTruthy());
  expect((view.getByTestId("skill-catalog-editor") as HTMLTextAreaElement).value).toBe(
    "Draft to keep",
  );
});

test("removal confirms the effect and uses the selected definition revision", async () => {
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-remove")).toBeTruthy());
  state.remove.mockResolvedValue({ status: "removed", detail: null });
  fireEvent.click(view.getByTestId("skill-catalog-remove"));
  await waitFor(() => expect(state.remove).toHaveBeenCalledWith("codex:custom", "old", undefined));
  expect(state.confirm).toHaveBeenCalledWith(
    expect.objectContaining({
      message:
        "Remove custom's SKILL.md on Example PC. Its companion files remain in the skill folder.",
      destructive: true,
    }),
  );
});

test("shows project scope and sends the registered project identity for edits", async () => {
  state.rows.push({
    id: "codex:custom",
    name: "custom",
    description: "Project help",
    source: "project",
    scope: "project",
    projectId: "project-one",
    projectName: "First project",
    providers: ["Codex"],
    installed: true,
    editable: true,
    removable: true,
    revision: "old",
  });
  state.read.mockImplementation(async (id: string, projectId?: string) => ({
    id,
    name: "custom",
    description: "Project help",
    source: "project" as const,
    scope: "project" as const,
    projectId,
    projectName: "First project",
    providers: ["Codex"],
    installed: true,
    editable: true,
    removable: true,
    revision: "old",
    content: "Project instructions",
    files: [],
  }));
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  fireEvent.click(view.getByTestId("skill-catalog-row-project-one-codex:custom"));
  await waitFor(() => expect(view.getByText("Project instructions")).toBeTruthy());
  expect(state.read).toHaveBeenCalledWith("codex:custom", "project-one");
  expect(view.getAllByText(/Project: First project/u).length).toBeGreaterThan(0);
  state.remove.mockResolvedValue({ status: "removed", detail: null });
  fireEvent.click(view.getByTestId("skill-catalog-remove"));
  await waitFor(() =>
    expect(state.remove).toHaveBeenCalledWith("codex:custom", "old", "project-one"),
  );
  expect(state.confirm).toHaveBeenCalledWith(
    expect.objectContaining({
      message:
        "Remove custom's SKILL.md from project First project on Example PC. Its companion files remain in the skill folder.",
    }),
  );
});

const compactCatalogStyle = { width: 320, padding: 16, boxSizing: "border-box" as const };

test("Skills search, refresh and detail stay inside a padded 320px panel", async () => {
  await page.viewport(320, 844);
  const view = render(
    <div style={compactCatalogStyle} data-testid="compact-catalog">
      <SkillCatalogSection serverId="host" computerName="Example PC" />
    </div>,
  );
  const panel = view.getByTestId("compact-catalog").getBoundingClientRect();
  const refresh = view.getByRole("button", { name: "Refresh" }).getBoundingClientRect();
  const list = view.getByTestId("skill-catalog-list-scroll").getBoundingClientRect();
  expect(refresh.right).toBeLessThanOrEqual(panel.right - 16 + 1);
  expect(list.right).toBeLessThanOrEqual(panel.right - 16 + 1);
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  await waitFor(() =>
    expect(view.getByTestId("skill-catalog-instructions").textContent).toBe(
      "Original instructions",
    ),
  );
  const detail = view.getByTestId("skill-catalog-detail").getBoundingClientRect();
  expect(detail.right).toBeLessThanOrEqual(panel.right - 16 + 1);
});

test.each([390, 1024])("Skills detail fits a %ipx browser", async (width) => {
  await page.viewport(width, 844);
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-instructions")).toBeTruthy());
  expect(view.container.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    path: `../../../../../output/research-ui-receiving-20261009/screenshots/skill-catalog-${width}.png`,
    element: view.container,
  });
});

test.each([390, 1024])(
  "provider groups and instructions scroll independently at %ipx",
  async (width) => {
    await page.viewport(width, 844);
    for (let i = 0; i < 18; i++) {
      state.rows.push({
        ...state.rows[0],
        id: `codex:extra-${i}`,
        name: `Skill ${i}`,
        providers: [i % 2 ? "Claude" : "Codex"],
      });
    }
    const read = state.read.getMockImplementation()!;
    state.read.mockImplementation(async (id, projectId) => ({
      ...(await read(id, projectId)),
      content: Array.from({ length: 100 }, (_, i) => `Instruction line ${i}`).join("\n"),
    }));
    const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
    expect(view.getByTestId("skill-catalog-provider-Codex")).toBeTruthy();
    expect(view.getByTestId("skill-catalog-provider-Claude")).toBeTruthy();
    fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
    await waitFor(() => expect(view.getByTestId("skill-catalog-instructions")).toBeTruthy());
    const list = view.getByTestId("skill-catalog-list-scroll");
    const text = view.getByTestId("skill-catalog-text-scroll");
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(text.scrollHeight).toBeGreaterThan(text.clientHeight);
    list.scrollTop = 160;
    expect(list.scrollTop).toBe(160);
    expect(text.scrollTop).toBe(0);
    text.scrollTop = 120;
    expect(text.scrollTop).toBe(120);
    expect(list.scrollTop).toBe(160);
    expect(view.container.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../output/research-ui-receiving-20261009/screenshots/skill-catalog-grouped-${width}.png`,
      element: view.container,
    });
    fireEvent.click(view.getByTestId("skill-catalog-edit"));
    const editor = view.getByTestId("skill-catalog-editor") as HTMLTextAreaElement;
    expect(editor.scrollHeight).toBeGreaterThan(editor.clientHeight);
    editor.scrollTop = 140;
    expect(editor.scrollTop).toBe(140);
    expect(list.scrollTop).toBe(160);
  },
);

test("cancel restores the selected draft while refresh refuses unsaved edits", async () => {
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  view.getByTestId("skill-catalog-row-codex:custom").focus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(view.getByTestId("skill-catalog-edit")).toBeTruthy());
  fireEvent.click(view.getByTestId("skill-catalog-edit"));
  fireEvent.change(view.getByTestId("skill-catalog-editor"), { target: { value: "Unsaved" } });
  fireEvent.click(view.getByRole("button", { name: "Refresh" }));
  expect(state.refetch).not.toHaveBeenCalled();
  expect((view.getByTestId("skill-catalog-editor") as HTMLTextAreaElement).value).toBe("Unsaved");
  fireEvent.click(view.getByRole("button", { name: "Cancel" }));
  expect(view.getByTestId("skill-catalog-instructions").textContent).toBe("Original instructions");
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Refresh" }));
  await waitFor(() => expect(state.refetch).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(state.read).toHaveBeenCalledTimes(2));
});

test("late detail delivery cannot replace the newly selected skill", async () => {
  const oldDetail = await state.read("codex:custom");
  state.read.mockClear();
  let complete: (detail: AgentSkillCatalogDetail) => void = () => {
    throw new Error("READ_NOT_STARTED");
  };
  state.read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const view = render(<SkillCatalogSection serverId="host" computerName="Example PC" />);
  fireEvent.click(view.getByTestId("skill-catalog-row-codex:custom"));
  fireEvent.click(view.getByTestId("skill-catalog-row-amble:managed"));
  await waitFor(() => expect(view.getByTestId("skill-catalog-edit")).toBeTruthy());
  await act(async () => {
    complete({ ...oldDetail, content: "Obsolete instructions" });
  });
  expect(view.getByTestId("skill-catalog-instructions").textContent).toBe("Original instructions");
  expect(view.queryByText("Obsolete instructions")).toBeNull();
  expect(state.read.mock.calls).toEqual([
    ["codex:custom", undefined],
    ["amble:managed", undefined],
  ]);
});
