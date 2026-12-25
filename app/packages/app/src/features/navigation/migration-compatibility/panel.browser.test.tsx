import React, { act, createElement, StrictMode, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { MigrationCompatibilityPanel, type MigrationCompatibilityPanelProps } from "./panel";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({ theme: "light", fontScale: 1.5, width: 390 }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => {
    const theme = fixture.theme === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.fontScale]),
      ),
    } as typeof theme;
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

const mounts: { container: HTMLDivElement; root: Root }[] = [];
function mount(props: MigrationCompatibilityPanelProps) {
  const container = document.createElement("div");
  container.dataset.testid = "compatibility-surface";
  Object.assign(container.style, {
    width: `${Math.min(fixture.width, 680)}px`,
    boxSizing: "border-box",
    background: fixture.theme === "dark" ? "#18181b" : "#fff",
  });
  document.body.append(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      <StrictMode>
        <MigrationCompatibilityPanel {...props} />
      </StrictMode>,
    ),
  );
  mounts.push({ container, root });
  return { container, root };
}
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  for (const { root, container } of mounts.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  fixture.theme = "light";
  fixture.fontScale = 1.5;
  fixture.width = 390;
});
function propsFixture() {
  const listDirectory = vi.fn(async (_cwd: string, path: string) => {
    if (path === ".")
      return {
        path,
        entries: [
          {
            name: "AGENTS.md",
            path: "AGENTS.md",
            kind: "file" as const,
            size: 100,
            modifiedAt: "2026-10-01",
          },
          {
            name: ".claude",
            path: ".claude",
            kind: "directory" as const,
            size: 0,
            modifiedAt: "2026-10-01",
          },
        ],
      };
    throw new Error("/private/account/key.json: access denied");
  });
  const props: MigrationCompatibilityPanelProps = {
    client: { listDirectory },
    cwd: "/project",
    scopeKey: "computer:project:workspace",
    active: true,
    projectName: "A long project name with imported Claude instructions and an accessible app",
    providerSnapshot: {
      provider: "codex",
      label: "Codex account on the selected computer",
      status: "ready",
      enabled: true,
      supportsMcpServers: true,
    },
    runtimeInfo: { provider: "codex", sessionId: "session", model: "gpt-5.4", modeId: "default" },
  };
  return { props, listDirectory };
}

test("compatibility findings fit real themes at phone and desktop widths with enlarged text", async () => {
  for (const theme of ["light", "dark"]) {
    fixture.theme = theme;
    for (const width of [320, 390, 1100]) {
      fixture.width = width;
      await page.viewport(width, 844);
      const { props, listDirectory } = propsFixture();
      const { container } = mount(props);
      expect(listDirectory).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Check project compatibility" }).click();
      await expect
        .poll(() => container.textContent)
        .toContain("COMPATIBILITY_DIRECTORY_UNAVAILABLE");
      expect(container.textContent).toContain("Runtime loading not reported");
      expect(container.textContent).toContain("Installed version not reported");
      expect(container.textContent).not.toContain("key.json");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      for (const control of container.querySelectorAll<HTMLElement>('[role="button"]')) {
        expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
        if (width < 700) expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      }
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      await page.viewport(width, Math.ceil(container.getBoundingClientRect().height) + 32);
      window.scrollTo({ top: 0 });
      container.scrollIntoView({ block: "start" });
      await page.getByTestId("compatibility-surface").screenshot({
        path: `.vitest-screenshots/migration-compatibility-${theme}-${width}-large-text.png`,
      });
      const mounted = mounts.pop()!;
      act(() => mounted.root.unmount());
      mounted.container.remove();
    }
  }
});

test("keyboard scanning and owner actions are explicit, and offline reports remain visibly stale", async () => {
  const { props, listDirectory } = propsFixture();
  const openFile = vi.fn();
  const openTools = vi.fn();
  const { container, root } = mount({ ...props, onOpenFile: openFile, onOpenTools: openTools });
  const scan = container.querySelector<HTMLElement>('[role="button"]')!;
  scan.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => listDirectory.mock.calls.length).toBe(2);
  await page.getByRole("button", { name: "Open AGENTS.md" }).click();
  await page.getByRole("button", { name: "Manage tools" }).click();
  expect(openFile).toHaveBeenCalledExactlyOnceWith("AGENTS.md");
  expect(openTools).toHaveBeenCalledOnce();
  await act(async () =>
    root.render(
      <StrictMode>
        <MigrationCompatibilityPanel
          {...props}
          client={null}
          onOpenFile={openFile}
          onOpenTools={openTools}
        />
      </StrictMode>,
    ),
  );
  expect(container.textContent).toContain("Connect to this computer");
  expect(container.textContent).toContain("Previous check.");
  expect(container.textContent).toContain("AGENTS.md");
  expect(listDirectory).toHaveBeenCalledTimes(2);
});

function runtimeFixture(
  sessionId = "session",
): NonNullable<MigrationCompatibilityPanelProps["runtimeInfo"]> {
  return {
    provider: "codex",
    sessionId,
    model: "gpt-5.4",
    modeId: "default",
    extra: {
      "amble.runtimeInspection": {
        version: 1,
        sessionId: "session",
        observedAt: "2026-10-08T12:00:00.000Z",
        configuredTools: ["project-tools"],
        engineVersion: "0.159.2",
        instructions: {
          status: "reported",
          sources: [
            { scope: "project", label: ".claude/rules/project-conventions.md" },
            { scope: "external", label: "Outside workspace" },
          ],
        },
        tools: [
          { name: "project-tools", outcome: "succeeded", observedAt: "2026-10-08T12:00:00.000Z" },
          { name: "research-tools", outcome: "failed", observedAt: "2026-10-08T12:01:00.000Z" },
        ],
        components: {
          skills: {
            observedAt: "2026-10-22T12:00:00.000Z",
            entries: [
              {
                name: "review:long-project-conventions",
                enabled: true,
                source: { scope: "project", label: ".agents/skills/review/SKILL.md" },
              },
              {
                name: "disabled-skill",
                enabled: false,
                source: { scope: "external", label: "Outside workspace" },
              },
              { name: "legacy-skill", enabled: null },
            ],
          },
          skillInvocations: [
            { name: "review:long-project-conventions", observedAt: "2026-10-22T12:01:00.000Z" },
          ],
          hookEvents: [
            { event: "SessionStart", outcome: "failed", observedAt: "2026-10-22T12:00:00.000Z" },
          ],
          settingSources: ["user", "project", "local"],
          configuredHookEvents: ["Stop"],
          reportedTools: ["Read"],
        },
      },
    },
  };
}

test("runtime evidence is themed, scoped and truthful about historical calls at compact widths", async () => {
  for (const theme of ["light", "dark"]) {
    for (const width of [320, 1100]) {
      fixture.theme = theme;
      fixture.width = width;
      await page.viewport(width, 844);
      const { props, listDirectory } = propsFixture();
      const runtimeInfo = runtimeFixture();
      const mismatchedRuntimeInfo = runtimeFixture("other");
      const { container, root } = mount({ ...props, runtimeInfo });
      expect(container.textContent).toContain("Reported for this conversation");
      expect(container.textContent).toContain("Last observed call succeeded");
      expect(container.textContent).toContain("Last observed call failed");
      expect(container.textContent).toContain("Configured at launch: project-tools");
      expect(container.textContent).toContain("not current connection or authentication checks");
      expect(container.textContent).toContain("Automatic memory settings, skill-body loading");
      expect(container.textContent).toContain("disabled-skill · Enumerated · Disabled");
      expect(container.textContent).toContain(
        "legacy-skill · Enumerated · Enablement not reported",
      );
      expect(container.textContent).toContain("Native invocation submitted");
      expect(container.textContent).toContain("SessionStart · Failed");
      expect(container.textContent).toContain(
        "Amble observation callbacks configured at launch: Stop",
      );
      expect(listDirectory).not.toHaveBeenCalled();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.viewport(width, Math.ceil(container.getBoundingClientRect().height) + 32);
      await page.getByTestId("compatibility-surface").screenshot({
        path: `../../../../../../../output/parity-effective-inspection-20261022/runtime-${theme}-${width}.png`,
      });
      await act(async () =>
        root.render(<MigrationCompatibilityPanel {...props} runtimeInfo={mismatchedRuntimeInfo} />),
      );
      expect(container.textContent).toContain("Runtime loading not reported");
      expect(container.textContent).not.toContain("project-tools");
      await act(async () =>
        root.render(
          <MigrationCompatibilityPanel {...props} runtimeInfo={runtimeInfo} client={null} />,
        ),
      );
      expect(container.textContent).toContain("Previous runtime evidence");
      await act(async () =>
        root.render(
          <MigrationCompatibilityPanel {...props} runtimeInfo={runtimeInfo} active={false} />,
        ),
      );
      expect(container.textContent).toBe("");
      const mounted = mounts.pop()!;
      act(() => mounted.root.unmount());
      mounted.container.remove();
    }
  }
});

function claudeSnapshot(
  snapshot: NonNullable<MigrationCompatibilityPanelProps["providerSnapshot"]>,
) {
  return { ...snapshot, provider: "claude", label: "Claude" };
}
function runtimeWithComponents(
  runtimeInfo: ReturnType<typeof runtimeFixture>,
  metadata: Record<string, unknown>,
  components: Record<string, unknown>,
) {
  return { ...runtimeInfo, extra: { "amble.runtimeInspection": { ...metadata, components } } };
}

test("Claude enumeration remains distinct from unknown skills and an empty native enumeration", async () => {
  const { props, listDirectory } = propsFixture();
  const runtimeInfo = runtimeFixture();
  runtimeInfo.provider = "claude";
  const snapshot = claudeSnapshot(props.providerSnapshot!);
  const { container, root } = mount({ ...props, providerSnapshot: snapshot, runtimeInfo });
  expect(container.textContent).toContain("Native skills");
  const metadata = runtimeInfo.extra!["amble.runtimeInspection"] as Record<string, unknown>;
  const unknownSkills = runtimeWithComponents(runtimeInfo, metadata, {
    skillInvocations: [],
    hookEvents: [],
  });
  await act(async () =>
    root.render(
      <MigrationCompatibilityPanel
        {...props}
        providerSnapshot={snapshot}
        runtimeInfo={unknownSkills}
      />,
    ),
  );
  expect(container.textContent).toContain("Skill enumeration not reported");
  expect(container.textContent).toContain("does not establish that hooks are disabled");
  const emptySkills = runtimeWithComponents(runtimeInfo, metadata, {
    skills: { entries: [], observedAt: "2026-10-22T12:00:00.000Z" },
    skillInvocations: [],
    hookEvents: [],
  });
  await act(async () =>
    root.render(
      <MigrationCompatibilityPanel
        {...props}
        providerSnapshot={snapshot}
        runtimeInfo={emptySkills}
      />,
    ),
  );
  expect(container.textContent).toContain("native response enumerated no skills");
  expect(listDirectory).not.toHaveBeenCalled();
});
