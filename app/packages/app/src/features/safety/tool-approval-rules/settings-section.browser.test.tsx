import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolApprovalRulesSnapshot } from "@getpaseo/protocol/tool-approval-rules";

function snapshot(overrides: Partial<ToolApprovalRulesSnapshot> = {}): ToolApprovalRulesSnapshot {
  return {
    fileState: "ok",
    rules: [
      { rule: "Bash", verb: "allow" },
      { rule: "mcp__mail__send(to=*@bad.example)", verb: "deny" },
    ],
    expired: [],
    ...overrides,
  };
}

const fixture = vi.hoisted(() => ({
  supported: true,
  owner: true,
  run: vi.fn(),
}));

vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.supported }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({ approvalRules: { run: fixture.run } }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        "host-a": {
          serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : ["workspace.read"] },
        },
      },
    }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) =>
      values ? `${key}:${Object.values(values).join(",")}` : key,
  }),
}));
vi.mock("@/components/settings", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  SettingsCard: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  SettingsRow: ({
    label,
    labelAccessory,
    hint,
    error,
    children,
    testID,
  }: {
    label?: string;
    labelAccessory?: React.ReactNode;
    hint?: React.ReactNode;
    error?: string | null;
    children?: React.ReactNode;
    testID?: string;
  }) => (
    <div data-testid={testID}>
      {label ? <span>{label}</span> : null}
      {labelAccessory}
      {hint}
      {error}
      {children}
    </div>
  ),
}));
vi.mock("@/components/settings/headings/settings-info-tip", () => ({
  SettingsInfoTip: ({ info, testID }: { info: React.ReactNode; testID?: string }) => (
    <button type="button" data-testid={testID} aria-label="About" data-info={String(info)} />
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    testID,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/form-field", () => ({
  Field: ({ children, error }: { children: React.ReactNode; error?: string | null }) => (
    <div>
      {children}
      {error ? <span data-testid="field-error">{error}</span> : null}
    </div>
  ),
  FormTextInput: ({
    initialValue,
    onChangeText,
    testID,
    editable,
  }: {
    initialValue?: string;
    onChangeText?: (value: string) => void;
    testID?: string;
    editable?: boolean;
  }) => {
    const onChange = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => onChangeText?.(event.target.value),
      [onChangeText],
    );
    return (
      <input
        data-testid={testID}
        defaultValue={initialValue}
        disabled={editable === false}
        onChange={onChange}
      />
    );
  },
}));
vi.mock("@/components/ui/segmented-control", () => ({
  SegmentedControl: ({
    options,
    value,
    onValueChange,
  }: {
    options: { value: string; label: string; testID?: string }[];
    value: string;
    onValueChange: (value: string) => void;
  }) => (
    <div data-value={value}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-testid={option.testID}
          onClick={() => onValueChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label }: { label: string }) => <span>{label}</span>,
}));
vi.mock("@/styles/settings", () => ({
  settingsStyles: {
    card: {},
    row: {},
    rowBorder: {},
    rowContent: {},
    rowTitle: {},
    rowHint: {},
    rowError: {},
    diagnosticCode: {},
  },
}));

import { ToolApprovalRulesSettingsSection } from "./settings-section";

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<ToolApprovalRulesSettingsSection serverId="host-a" />);
  });
}

function byId(testId: string): HTMLElement | null {
  return container!.querySelector(`[data-testid="${testId}"]`);
}

async function type(testId: string, value: string) {
  const input = byId(testId) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(testId: string) {
  await act(async () => (byId(testId) as HTMLButtonElement).click());
}

beforeEach(() => {
  fixture.supported = true;
  fixture.owner = true;
  fixture.run.mockReset();
  fixture.run.mockResolvedValue({ result: { op: "list", snapshot: snapshot() } });
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
});

describe("tool approval rules setting", () => {
  it("shows nothing on an older host or for someone who is not the owner", async () => {
    fixture.supported = false;
    await render();
    expect(container!.textContent).toBe("");
    cleanup();
    fixture.supported = true;
    fixture.owner = false;
    await render();
    expect(container!.textContent).toBe("");
    expect(fixture.run).not.toHaveBeenCalled();
  });

  it("keeps the visible text short and puts the full explanation in the info tip", async () => {
    await render();
    const text = container!.textContent ?? "";
    expect(text).toContain("toolApprovalRules.short");
    expect(text).not.toContain("toolApprovalRules.hint");
    expect(text).not.toContain("toolApprovalRules.examples");
    const info = byId("approval-rules-info");
    expect(info?.getAttribute("data-info")).toContain("toolApprovalRules.hint");
    expect(info?.getAttribute("data-info")).toContain("toolApprovalRules.examples");
  });

  it("lists the strictest rules first", async () => {
    await render();
    const rows = [
      ...container!.querySelectorAll(
        '[data-testid^="approval-rule-mcp"], [data-testid="approval-rule-Bash"]',
      ),
    ];
    expect(rows.map((row) => row.getAttribute("data-testid"))).toEqual([
      "approval-rule-mcp__mail__send(to=*@bad.example)",
      "approval-rule-Bash",
    ]);
  });

  it("adds a rule with the chosen verb and clears the field", async () => {
    await render();
    fixture.run.mockResolvedValueOnce({
      result: {
        op: "put",
        snapshot: snapshot({ rules: [{ rule: "Write", verb: "deny" }] }),
      },
    });
    await type("approval-rule-input", "Write");
    await click("approval-rule-verb-deny");
    await click("approval-rule-add");
    expect(fixture.run).toHaveBeenLastCalledWith({ op: "put", rule: "Write", verb: "deny" });
    expect(byId("approval-rule-Write")).not.toBeNull();
    expect((byId("approval-rule-input") as HTMLInputElement).value).toBe("");
    expect(byId("approval-rules-message")?.textContent).toBe("toolApprovalRules.status.saved");
  });

  it("removes a rule", async () => {
    await render();
    fixture.run.mockResolvedValueOnce({
      result: { op: "remove", snapshot: snapshot({ rules: [] }) },
    });
    await click("approval-rule-remove-Bash");
    expect(fixture.run).toHaveBeenLastCalledWith({ op: "remove", rule: "Bash" });
    expect(byId("approval-rules-empty")).not.toBeNull();
  });

  it("says why a rule was refused and keeps the list", async () => {
    await render();
    fixture.run.mockRejectedValueOnce(
      Object.assign(new Error("no"), { code: "TOOL_APPROVAL_RULES_INVALID" }),
    );
    await type("approval-rule-input", "bad(");
    await click("approval-rule-add");
    expect(byId("approval-rules-message")?.textContent).toBe("toolApprovalRules.status.invalid");
    expect(byId("approval-rule-Bash")).not.toBeNull();
  });

  it("does not offer edits while the saved file cannot be read", async () => {
    fixture.run.mockResolvedValue({
      result: { op: "list", snapshot: snapshot({ fileState: "unreadable", rules: [] }) },
    });
    await render();
    expect(byId("approval-rules-status")?.textContent).toBe("toolApprovalRules.status.unreadable");
    expect((byId("approval-rule-add") as HTMLButtonElement).disabled).toBe(true);
    expect((byId("approval-rule-input") as HTMLInputElement).disabled).toBe(true);
  });

  it("saves a proposal from an ended request", async () => {
    fixture.run.mockResolvedValue({
      result: {
        op: "list",
        snapshot: snapshot({
          expired: [
            {
              agentId: "a1",
              requestId: "r1",
              tool: "Bash",
              invocation: "Bash(command=git status)",
              proposal: "Bash(command=git status)",
              expiredAt: 1,
            },
          ],
        }),
      },
    });
    await render();
    fixture.run.mockResolvedValueOnce({
      result: { op: "save_expired", status: "saved", snapshot: snapshot() },
    });
    await act(async () =>
      (
        container!.querySelector('[data-testid="approval-expired-row"] button') as HTMLElement
      ).click(),
    );
    expect(fixture.run).toHaveBeenLastCalledWith({
      op: "save_expired",
      agentId: "a1",
      expiredRequestId: "r1",
    });
    expect(byId("approval-rules-message")?.textContent).toBe(
      "toolApprovalRules.expired.status.saved",
    );
  });

  it("dry-runs a call with name=value arguments and shows the verdict", async () => {
    await render();
    fixture.run.mockResolvedValueOnce({
      result: {
        op: "test",
        result: {
          tool: "mcp__mail__send",
          invocation: "mcp__mail__send(to=a@bad.example)",
          verdict: "deny",
          decidingRules: ["mcp__mail__send(to=*@bad.example)"],
          matched: [],
          detail: "",
        },
      },
    });
    await type("approval-test-tool", "mcp__mail__send");
    await type("approval-test-args", "to=a@bad.example");
    await click("approval-test-run");
    expect(fixture.run).toHaveBeenLastCalledWith({
      op: "test",
      tool: "mcp__mail__send",
      args: { to: "a@bad.example" },
    });
    expect(byId("approval-test-result")?.textContent).toContain(
      "toolApprovalRules.test.verdict.deny",
    );
  });
});

function cleanup() {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
}
