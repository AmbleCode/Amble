/** @vitest-environment jsdom */
import React, { useState, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ProjectScriptDraft } from "@/utils/project-config-form";
import { ProjectPreviewSetup } from "./setup";

const Passthrough = vi.hoisted(
  () =>
    ({ children }: { children?: ReactNode }) =>
      children ?? null,
);
vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({
    data: { status: "ready", scripts: { web: { command: "npm run dev" } } },
    isPending: false,
    error: null,
    reset: () => {},
    mutate: () => {},
  }),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: {
    children?: ReactNode;
    onPress(): void;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/alert", () => ({ Alert: Passthrough }));
vi.mock("@/components/ui/form-field", () => ({ Field: Passthrough, FormTextInput: () => null }));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("@/utils/project-config-form", () => ({
  configToDraft: (config: { scripts: Record<string, unknown> }) => ({
    scripts: Object.keys(config.scripts).map((name) => ({ id: name, name })),
  }),
}));
vi.mock("./setup-plan", () => ({ inspectPreviewPlan: async () => null }));

afterEach(cleanup);

function Form() {
  const [draft, setDraft] = useState<{ scripts: ProjectScriptDraft[] }>({ scripts: [] });
  return (
    <>
      <span data-testid="names">{draft.scripts.map((script) => script.name).join()}</span>
      <ProjectPreviewSetup
        client={{ readProjectPreviewPlan: async () => Promise.reject(new Error("unused")) }}
        repoRoot="/project"
        disabled={false}
        draft={draft}
        setDraft={setDraft}
      />
    </>
  );
}

it("adds the proposed scripts to an empty draft and then steps aside", () => {
  render(<Form />);
  fireEvent.click(screen.getByTestId("preview-apply"));
  expect(screen.getByTestId("names").textContent).toBe("web");
  expect(screen.queryByTestId("preview-setup")).toBeNull();
});
