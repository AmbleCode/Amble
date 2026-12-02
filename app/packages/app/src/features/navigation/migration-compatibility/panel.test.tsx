/** @vitest-environment jsdom */
import React, { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { MigrationCompatibilityPanel, type MigrationCompatibilityPanelProps } from "./panel";
import { i18n } from "@/i18n/i18next";

vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => true }));
beforeEach(async () => {
  await i18n.changeLanguage("en");
});
afterEach(cleanup);
function fixture() {
  const listDirectory = vi.fn(async (_cwd: string, path: string) => ({
    path,
    entries: [
      {
        name: "AGENTS.md",
        path: "AGENTS.md",
        kind: "file" as const,
        size: 100,
        modifiedAt: "2026-10-01",
      },
    ],
  }));
  const props: MigrationCompatibilityPanelProps = {
    active: true,
    client: { listDirectory },
    cwd: "/project",
    scopeKey: "host:project",
    projectName: "Timer",
    providerSnapshot: {
      provider: "codex",
      label: "Codex",
      enabled: true,
      status: "ready",
      supportsMcpServers: true,
    },
  };
  return { props, listDirectory };
}

test("reports workspace origin and unknown loading/version after explicit scan, with retained owner callbacks", async () => {
  const { props, listDirectory } = fixture();
  const openFile = vi.fn();
  const openTools = vi.fn();
  const software = vi.fn();
  const view = render(
    <StrictMode>
      <MigrationCompatibilityPanel
        {...props}
        onOpenFile={openFile}
        onOpenTools={openTools}
        onOpenAgentSoftware={software}
      />
    </StrictMode>,
  );
  expect(listDirectory).not.toHaveBeenCalled();
  expect(view.getByText("Runtime loading not reported")).toBeTruthy();
  expect(view.getByText("Installed version not reported.")).toBeTruthy();
  expect(
    view.getByText("External tools supported; connection and loading are not reported here."),
  ).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Check project compatibility" }));
  await waitFor(() => expect(view.getByText("AGENTS.md")).toBeTruthy());
  expect(view.getByText("Instructions · Shared agent files · Workspace")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Open AGENTS.md" }));
  fireEvent.click(view.getByRole("button", { name: "Manage tools" }));
  fireEvent.click(view.getByRole("button", { name: "Agent software" }));
  expect(openFile).toHaveBeenCalledExactlyOnceWith("AGENTS.md");
  expect(openTools).toHaveBeenCalledOnce();
  expect(software).toHaveBeenCalledOnce();
});

test("shows denied discovery without exposing raw host errors or claiming a successful empty scan", async () => {
  const { props, listDirectory } = fixture();
  listDirectory.mockRejectedValue(new Error("/private/credentials.json: denied"));
  const view = render(<MigrationCompatibilityPanel {...props} />);
  fireEvent.click(view.getByRole("button", { name: "Check project compatibility" }));
  await waitFor(() =>
    expect(view.getByRole("alert").textContent).toContain("COMPATIBILITY_DIRECTORY_UNAVAILABLE"),
  );
  expect(
    view.queryByText("No supported configuration files found in the checked locations."),
  ).toBeNull();
  expect(view.container.textContent).not.toContain("credentials.json");
});

test("active and disconnected surfaces cannot issue reads, while a new project clears old findings", async () => {
  const { props, listDirectory } = fixture();
  const view = render(<MigrationCompatibilityPanel {...props} active={false} />);
  expect(view.queryByTestId("migration-compatibility")).toBeNull();
  view.rerender(<MigrationCompatibilityPanel {...props} client={null} />);
  expect(view.getByText("Connect to this computer to check project files.")).toBeTruthy();
  expect(
    (view.getByRole("button", { name: "Check project compatibility" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  view.rerender(<MigrationCompatibilityPanel {...props} />);
  fireEvent.click(view.getByRole("button", { name: "Check project compatibility" }));
  await waitFor(() => expect(view.getByText("AGENTS.md")).toBeTruthy());
  view.rerender(
    <MigrationCompatibilityPanel
      {...props}
      scopeKey="host:new-project"
      cwd="/new-project"
      projectName="New project"
    />,
  );
  expect(view.queryByText("AGENTS.md")).toBeNull();
  expect(listDirectory).toHaveBeenCalledOnce();
});
