import React from "react";
import { strToU8, zipSync } from "fflate";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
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
const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  compact: false,
}));
const picker = vi.hoisted(() => ({
  pickFiles: vi.fn(
    async (): Promise<
      { fileName: string; readBytes(maxBytes: number): Promise<Uint8Array> }[] | null
    > => null,
  ),
}));
vi.mock("@/hooks/use-file-picker", () => ({
  useFilePicker: () => picker,
}));
vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async () => undefined),
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<object>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
      },
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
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
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
import { SetupImportSection } from "./section";
import { openSetupImport, type SetupImportPort } from "./model";
afterEach(() => {
  cleanup();
  picker.pickFiles.mockReset();
  picker.pickFiles.mockResolvedValue(null);
});
const PROJECTS = [{ id: "project", name: "A project with a long descriptive name" }];
const OUT = "../../../../../../../output/docs-research-implementation-20261008/setup-import";
async function capture(view: ReturnType<typeof render>, name: string, compact: boolean) {
  // Vitest's iframe clips element captures at its boundary. Expand capture height
  // after compact viewport assertions to include recovery and footer controls.
  await page.viewport(compact ? 390 : 1280, 1800);
  await page.screenshot({ path: `${OUT}/${name}.png`, element: view.container });
  await page.viewport(compact ? 390 : 1280, compact ? 844 : 900);
}
async function form(mode: "dark" | "light", compact: boolean, conflict = false) {
  fixture.mode = mode;
  fixture.compact = false;
  await page.viewport(compact ? 390 : 1280, compact ? 844 : 900);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
  const port = createPort(conflict);
  const view = render(
    <SetupImportSection
      scopeKey="host"
      computerName="Design computer"
      projects={PROJECTS}
      port={port}
      available
    />,
  );
  await page.getByTestId("setup-import-project-trigger").click();
  await page.getByText("A project with a long descriptive name", { exact: true }).click();
  // The repository's Gorhom browser stub renders native sheets as null. Choose via
  // the real desktop picker, then exercise the real compact form and review sizing.
  // Native compact project-picker acceptance remains an installed-device check.
  fixture.compact = compact;
  view.rerender(
    <SetupImportSection
      scopeKey="host"
      computerName="Design computer"
      projects={PROJECTS}
      port={port}
      available
    />,
  );
  fireEvent.change(view.getByTestId("setup-import-source"), {
    target: { value: "Team export / MIT" },
  });
  fireEvent.change(view.getByTestId("setup-import-content"), {
    target: {
      value:
        "---\nname: team\ndescription: Team guide\n---\nRead references/guide.md before changing interfaces.",
    },
  });
  fireEvent.change(view.getByTestId("setup-import-companions"), {
    target: {
      value:
        '[{"path":"references/guide.md","content":"Preserve public interfaces and project grants."},{"path":"LICENSE","content":"MIT"}]',
    },
  });
  fireEvent.click(view.getByTestId("setup-import-preview"));
  await waitFor(() => expect(view.getByTestId("setup-import-apply")).toBeTruthy());
  return { view, port };
}
test.each(["dark", "light"] as const)(
  "review is readable at compact and desktop widths in %s",
  async (mode) => {
    for (const compact of [false, true]) {
      const { view, port } = await form(mode, compact);
      expect(view.getByTestId("setup-import-apply").getAttribute("aria-disabled")).toBe("true");
      expect(view.getByText(".agents/skills/team/references/guide.md")).toBeTruthy();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(compact ? 390 : 1280);
      await capture(view, `review-${mode}-${compact ? "compact" : "desktop"}`, compact);
      fireEvent.click(view.getByTestId("setup-import-approved"));
      fireEvent.click(view.getByTestId("setup-import-apply"));
      await waitFor(() => expect(view.getByText("Import complete")).toBeTruthy());
      expect(port.apply).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: "project" }),
        "a".repeat(64),
        // No skill guard findings, so applying acknowledges none.
        false,
      );
      fireEvent.click(view.getByText("Back to draft"));
      expect((view.getByTestId("setup-import-content") as HTMLTextAreaElement).value).toContain(
        "Read references/guide.md",
      );
      cleanup();
    }
  },
);
test("conflicts expose both versions and preserve the draft", async () => {
  const { view, port } = await form("dark", true, true);
  expect(view.queryByTestId("setup-import-approved")).toBeNull();
  expect(view.getAllByText("Existing owner's changes").length).toBe(3);
  fireEvent.click(view.getByTestId("setup-import-apply"));
  expect(port.apply).not.toHaveBeenCalled();
  await capture(view, "conflict-dark-compact", true);
});
test("MCP review excludes credential fields and copies only the inert reviewed proposal", async () => {
  const { view, port } = await form("dark", true);
  fireEvent.click(view.getByText("Back to draft"));
  fireEvent.click(view.getByText("MCP configuration"));
  fireEvent.change(view.getByTestId("setup-import-content"), {
    target: {
      value:
        '{"mcpServers":{"docs":{"url":"https://example.test/mcp","headers":{"Authorization":"Bearer opaque-private-value"}}}}',
    },
  });
  fireEvent.click(view.getByTestId("setup-import-preview"));
  await waitFor(() => expect(view.getByText("Excluded: docs: header values")).toBeTruthy());
  expect(view.container.textContent).not.toContain("opaque-private-value");
  fireEvent.click(view.getByTestId("setup-import-approved"));
  fireEvent.click(view.getByTestId("setup-import-apply"));
  await waitFor(() =>
    expect(port.apply).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "mcp-reference",
        files: [
          expect.objectContaining({
            path: "mcp.json",
            content: expect.not.stringContaining("opaque-private-value"),
          }),
        ],
      }),
      "a".repeat(64),
      false,
    ),
  );
  expect(view.getByText("Copy reviewed Tools configuration")).toBeTruthy();
  await capture(view, "mcp-reference-dark-compact", true);
});

function createPort(conflict: boolean): SetupImportPort {
  const port: SetupImportPort = {
    preview: vi.fn(async (request: Parameters<SetupImportPort["preview"]>[0]) => ({
      revision: "a".repeat(64),
      source: request.source,
      destination: ".agents/skills/team",
      files: request.files.map((file) => ({
        ...file,
        path: `.agents/skills/team/${file.path}`,
        previousContent: conflict ? "Existing owner's changes" : null,
        status: conflict ? ("conflict" as const) : ("new" as const),
      })),
    })),
    apply: vi.fn(
      async (): ReturnType<SetupImportPort["apply"]> => ({
        status: "imported",
        files: [{ path: ".agents/skills/team/SKILL.md", status: "imported" }],
      }),
    ),
  };
  return port;
}
test("selected files update visible drafts before the exact reviewed payload is sent", async () => {
  const { view, port } = await form("dark", true);
  fireEvent.click(view.getByText("Back to draft"));
  picker.pickFiles.mockResolvedValueOnce([
    {
      fileName: "SKILL.md",
      readBytes: async () => new TextEncoder().encode("Newly selected instructions"),
    },
    { fileName: "LICENSE", readBytes: async () => new TextEncoder().encode("MIT license") },
  ]);
  fireEvent.click(view.getByText("Choose SKILL.md and companion files, or a .zip"));
  await waitFor(() =>
    expect((view.getByTestId("setup-import-content") as HTMLTextAreaElement).value).toBe(
      "Newly selected instructions",
    ),
  );
  expect((view.getByTestId("setup-import-companions") as HTMLTextAreaElement).value).toContain(
    "MIT license",
  );
  fireEvent.click(view.getByTestId("setup-import-preview"));
  await waitFor(() =>
    expect(port.preview).toHaveBeenLastCalledWith(
      expect.objectContaining({
        files: [
          { path: "SKILL.md", content: "Newly selected instructions" },
          { path: "LICENSE", content: "MIT license" },
        ],
      }),
    ),
  );
});

test("a chosen skill folder and a zip fill the draft with nested paths", async () => {
  const { view } = await form("dark", false);
  const skill = "---\nname: release-notes\ndescription: Notes.\n---\nWrite them.";
  const value = (id: string) => (view.getByTestId(id) as HTMLTextAreaElement).value;
  fireEvent.click(view.getByText("Back to draft"));
  fireEvent.click(view.getByText("Choose a skill folder"));
  const input = document.querySelector<HTMLInputElement>(
    '[data-testid="setup-import-folder-input"]',
  )!;
  expect(input.webkitdirectory).toBe(true);
  const transfer = new DataTransfer();
  for (const [path, content] of [
    ["release-notes/SKILL.md", skill],
    ["release-notes/references/style.md", "Short."],
  ]) {
    const file = new File([content!], path!.split("/").pop()!);
    Object.defineProperty(file, "webkitRelativePath", { value: path });
    transfer.items.add(file);
  }
  // DataTransfer copies keep the object, and with it the folder path.
  Object.defineProperty(input, "files", { value: Array.from(transfer.files) });
  fireEvent.change(input);
  await waitFor(() => expect(value("setup-import-namespace")).toBe("release-notes"));
  expect(value("setup-import-content")).toBe(skill);
  expect(value("setup-import-companions")).toContain("references/style.md");

  const zipped = zipSync({ "other/SKILL.md": strToU8(skill.replace("release-notes", "other")) });
  picker.pickFiles.mockResolvedValueOnce([
    { fileName: "other.zip", readBytes: async () => zipped },
  ]);
  fireEvent.click(view.getByText("Choose SKILL.md and companion files, or a .zip"));
  await waitFor(() => expect(value("setup-import-namespace")).toBe("other"));
  expect(document.querySelector('[data-testid="setup-import-folder-input"]')).toBeNull();
  await capture(view, "skill-archive-draft", false);
});

test("caller-owned reviewed draft survives form remount and still requires Preview and Apply", async () => {
  const port = createPort(false);
  const model = openSetupImport(port);
  const close = vi.spyOn(model, "close");
  model.selectProject(PROJECTS[0]!);
  model.change("source", "Bot reviewed proposal and exact digest");
  model.change("namespace", "bot-reviewed");
  model.change("text", "# Reviewed definition\nPreserve the person's edited draft.");
  const props = {
    scopeKey: "bot-review",
    computerName: "Selected computer",
    projects: PROJECTS,
    port,
    available: true,
    model,
  };
  const first = render(<SetupImportSection {...props} />);
  expect(port.preview).not.toHaveBeenCalled();
  expect(port.apply).not.toHaveBeenCalled();
  first.unmount();
  expect(close).not.toHaveBeenCalled();
  const second = render(<SetupImportSection {...props} />);
  expect((second.getByTestId("setup-import-content") as HTMLTextAreaElement).value).toContain(
    "Preserve the person's edited draft.",
  );
  fireEvent.click(second.getByTestId("setup-import-preview"));
  await waitFor(() => expect(port.preview).toHaveBeenCalled());
  expect(port.apply).not.toHaveBeenCalled();
  fireEvent.click(second.getByTestId("setup-import-approved"));
  fireEvent.click(second.getByTestId("setup-import-apply"));
  await waitFor(() =>
    expect(port.apply).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "project", namespace: "bot-reviewed" }),
      "a".repeat(64),
      false,
    ),
  );
  second.unmount();
  model.close();
  expect(close).toHaveBeenCalledOnce();
});
