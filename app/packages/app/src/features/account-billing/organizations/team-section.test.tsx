/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import type { OrganizationResponse } from "@getpaseo/protocol/account-organizations";
import { TeamSection } from "./team-section";
import type { OrganizationExchange } from "./use-team";

vi.mock("./transport", () => ({ exchangeOrganization: vi.fn() }));
vi.mock("./computer-sharing", () => ({ ComputerSharing: () => null }));
vi.mock("./team-computers", () => ({ TeamComputers: () => null }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock("@/features/account-billing/subscriptions/availability/index", () => ({
  areInAppSubscriptionsEnabled: () => true,
}));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => true }));
// Plain stand-ins: this test is about what is offered and what is sent, not how rows look.
vi.mock("@/components/settings", () => {
  interface Row {
    label: string;
    hint?: string;
    error?: string;
    children?: React.ReactNode;
  }
  function Row({ label, hint, error, children }: Row) {
    return (
      <div data-label={label}>
        {label}
        {hint}
        {error}
        {children}
      </div>
    );
  }
  return {
    SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
    SettingsCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SettingsRow: Row,
    SettingsInput: Row,
    SettingsSelect: ({ label, options }: Row & { options: { label: string }[] }) => (
      <Row label={label}>{options.map((option) => option.label).join("|")}</Row>
    ),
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
  };
});

const me = "11111111-1111-4111-8111-111111111111";
const them = "22222222-2222-4222-8222-222222222222";
const orgId = "33333333-3333-4333-8333-333333333333";

function reply(role: "owner" | "member"): OrganizationResponse {
  return {
    userId: me,
    organizations: [{ id: orgId, name: "Field", role }],
    organization: {
      id: orgId,
      name: "Field",
      role,
      revision: 4,
      seats: { limit: 3, used: 2 },
      billedToMe: role === "owner",
      members: [
        { userId: me, name: "Ada", role },
        { userId: them, name: "Lin", role: "member" },
      ],
      invites: [],
    },
  };
}

let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(exchange: OrganizationExchange) {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(<TeamSection userId={me} exchange={exchange} />));
}
const button = (label: string) =>
  [...container.querySelectorAll("button")].find((item) => item.textContent === label);

test("stays hidden while the account service does not offer teams", async () => {
  await render(async () => {
    throw new Error("ORG_UNAVAILABLE");
  });
  expect(container.textContent).toBe("");
});

test("an owner can manage people and is told membership grants no access", async () => {
  await render(async () => reply("owner"));
  expect(container.textContent).toContain("gives nobody access to a computer");
  expect(container.textContent).toContain("2 of 3 seats used");
  expect(container.textContent).toContain(
    "One of your Business seats, 2 of 3 used. They pay nothing.",
  );
  expect(container.textContent).toContain("Owner|Admin|Member|Remove from team…");
  expect(button("Make invite link")).toBeDefined();
  expect(button("Delete team")).toBeDefined();
});

test("a member gets no management controls", async () => {
  await render(async () => reply("member"));
  expect(container.textContent).not.toContain("Remove from team");
  expect(button("Make invite link")).toBeUndefined();
  expect(button("Delete team")).toBeUndefined();
  expect(button("Leave")).toBeDefined();
});

test("sends a change at the shown revision and explains a refusal", async () => {
  const exchange = vi.fn<OrganizationExchange>(async (_userId, command) => {
    if (command.kind === "leave") throw new Error("ORG_LAST_OWNER");
    return reply("owner");
  });
  await render(exchange);
  await act(async () => button("Leave")!.click());
  expect(exchange.mock.calls.map((call) => call[1])).toContainEqual({
    kind: "leave",
    orgId,
    revision: 4,
  });
  expect(container.textContent).toContain("A team needs an owner.");
});
