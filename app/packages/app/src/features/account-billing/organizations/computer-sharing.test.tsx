/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Organization } from "@getpaseo/protocol/account-organizations";
import type { TeamMemberAccessState } from "@getpaseo/protocol/team-member";
import { SEND_WARNING } from "./access";
import { ComputerSharing } from "./computer-sharing";

const host = vi.hoisted(() => ({
  supported: true,
  confirm: true,
  send: vi.fn(),
}));

vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => host.confirm) }));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [{ serverId: "h1", label: "Desk" }],
  useHostRuntimeClient: () => ({ teamMemberAccess: host.send }),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => host.supported }));
vi.mock("@/projects/host-projects", () => ({
  useHostProjects: () => [
    { viewKey: "p", projectName: "App", hosts: [{ serverId: "h1", projectId: "p1" }] },
  ],
}));
vi.mock("@/components/settings", () => {
  interface Row {
    label: string;
    hint?: string;
    children?: React.ReactNode;
  }
  function Row({ label, hint, children }: Row) {
    return (
      <div data-label={label}>
        {label}
        {hint}
        {children}
      </div>
    );
  }
  return {
    SettingsCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SettingsRow: Row,
    SettingsAction: ({
      actionLabel,
      onPress,
      disabled,
      ...row
    }: Row & { actionLabel: string; onPress(): void; disabled?: boolean }) => (
      <Row {...row}>
        <button type="button" disabled={disabled} onClick={onPress}>
          {actionLabel}
        </button>
      </Row>
    ),
    SettingsSwitch: ({
      value,
      onValueChange,
      ...row
    }: Row & { value: boolean; onValueChange(next: boolean): void }) => (
      <Row {...row}>
        <button type="button" onClick={() => onValueChange(!value)}>
          {value ? "on" : "off"}
        </button>
      </Row>
    ),
    SettingsSelect: ({
      options,
      value,
      onValueChange,
      ...row
    }: Row & {
      value: string;
      options: { value: string; label: string }[];
      onValueChange(next: string): void;
    }) => (
      <Row {...row}>
        [{value}]
        {options.map((option) => (
          <button type="button" key={option.value} onClick={() => onValueChange(option.value)}>
            {option.label}
          </button>
        ))}
      </Row>
    ),
  };
});

const me = "11111111-1111-4111-8111-111111111111";
const sam = "22222222-2222-4222-8222-222222222222";
const ref = "55555555-5555-4555-8555-555555555555";
const team = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Crew",
  members: [
    { userId: me, name: "Me", role: "owner" },
    { userId: sam, memberRef: ref, name: "Sam", role: "member" },
  ],
} as unknown as Organization;

const shared: TeamMemberAccessState = {
  orgId: team.id,
  people: [],
  activity: [],
  computerLink: "amble://team-computer#x",
};

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  host.supported = true;
  host.confirm = true;
  host.send.mockReset().mockResolvedValue(shared);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(teamIds: string[] = [team.id], shown: Organization | null = team) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(<ComputerSharing team={shown} userId={me} teamIds={teamIds} />),
  );
}
async function press(label: string) {
  const button = [...container.querySelectorAll("button")].find((b) => b.textContent === label);
  await act(async () => button!.click());
}

test("shows nothing for a computer that cannot share, or is not yours", async () => {
  host.supported = false;
  await render();
  expect(container.textContent).toBe("");
  expect(host.send).not.toHaveBeenCalled();
});

test("offers only the other people, with nothing on", async () => {
  await render();
  expect(container.textContent).toContain("SamWaiting for access");
  expect(host.send).toHaveBeenCalledTimes(1);
  expect(container.querySelector('[data-label="Me"]')).toBeNull();
  expect(container.textContent).toContain("Sam: chats in Appoff");
});

test("gives a new person nothing until Give access, after an honest warning", async () => {
  await render();
  await press("Collaborator: read and send");
  const project = container.querySelector('[data-label="Sam: chats in App"] button');
  await act(async () => (project as HTMLButtonElement).click());
  // Choosing is only a draft.
  expect(host.send).toHaveBeenCalledTimes(1);
  host.confirm = false;
  await press("Give access");
  expect(host.send).toHaveBeenCalledTimes(1);
  host.confirm = true;
  await press("Give access");
  expect(host.send).toHaveBeenLastCalledWith({
    kind: "set",
    accountId: sam,
    label: "Sam",
    memberRef: ref,
    revision: null,
    chats: { level: "send", projectIds: ["p1"], chatIds: [] },
  });
  expect(SEND_WARNING).toContain("not a sandbox");
});

test("cannot give access to no project", async () => {
  await render();
  const give = [...container.querySelectorAll("button")].find(
    (b) => b.textContent === "Give access",
  );
  expect(give).toBeDefined();
  await act(async () => give!.click());
  expect(host.send).toHaveBeenCalledTimes(1);
});

test("grants one project and removes access", async () => {
  host.send.mockResolvedValue({
    ...shared,
    people: [
      {
        accountId: sam,
        memberRef: ref,
        label: "Sam",
        revision: 2,
        chats: { level: "read", projectIds: [], chatIds: [] },
      },
    ],
  });
  await render();
  const project = container.querySelector('[data-label="Sam: chats in App"] button');
  await act(async () => (project as HTMLButtonElement).click());
  expect(host.send).toHaveBeenLastCalledWith(
    expect.objectContaining({
      revision: 2,
      chats: { level: "read", projectIds: ["p1"], chatIds: [] },
    }),
  );
  await press("No chats");
  expect(host.send).toHaveBeenLastCalledWith({ kind: "revoke", accountId: sam });
});

test("stops sharing with a team this account is no longer in, even with no team left", async () => {
  await render([], null);
  expect(host.send).toHaveBeenCalledWith({ kind: "unlink" });
});

test("removes access given before a person left and rejoined", async () => {
  host.send.mockResolvedValueOnce({
    ...shared,
    people: [
      {
        accountId: sam,
        memberRef: "66666666-6666-4666-8666-666666666666",
        label: "Sam",
        revision: 1,
        chats: { level: "read", projectIds: [], chatIds: [] },
      },
    ],
  });
  await render();
  expect(host.send).toHaveBeenCalledWith({ kind: "revoke", accountId: sam });
});

test("removes the access of someone who is no longer in the team", async () => {
  const former = "44444444-4444-4444-8444-444444444444";
  host.send.mockResolvedValueOnce({
    ...shared,
    people: [
      {
        accountId: former,
        label: "Alex",
        revision: 1,
        chats: { level: "read", projectIds: [], chatIds: [] },
      },
    ],
  });
  await render();
  expect(host.send).toHaveBeenCalledWith({ kind: "revoke", accountId: former });
  expect(host.send).not.toHaveBeenCalledWith({ kind: "unlink" });
});
