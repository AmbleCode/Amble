/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { TeamDrawer } from "./team-drawer";

void i18n;

const fixture = vi.hoisted(() => ({ confirm: vi.fn(async () => true) }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    children,
    testID,
  }: React.PropsWithChildren<{ visible: boolean; testID?: string }>) =>
    visible ? <div data-testid={testID}>{children}</div> : null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
    testID,
  }: React.PropsWithChildren<{
    disabled?: boolean;
    onPress?: () => void;
    testID?: string;
  }>) => (
    <button type="button" data-testid={testID} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));

beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.confirm.mockReset().mockResolvedValue(true);
});
afterEach(cleanup);

const team = { id: "team-1", label: "Field crew", expiresAt: Date.now() + 3_600_000 };
const members = [
  { id: "device-1", label: "Alex phone", app: "Field Notes" },
  { id: "device-2", label: "Sam tablet", app: "Field Notes" },
];
const noop = () => {};
const noopAsync = async () => {};
const emptyMembers: { id: string; label: string; app: string }[] = [];
const emptyBans: { publicKey: string; label: string; scope: "team" | "host"; teamId?: string }[] =
  [];

it("lists member devices and keeps promotion disabled with an explanation", () => {
  const view = render(
    <TeamDrawer
      team={team}
      members={members}
      bans={emptyBans}
      busy={false}
      onClose={noop}
      onKick={noopAsync}
      onBan={noopAsync}
      onUnban={noopAsync}
      onDelete={noopAsync}
    />,
  );
  expect(view.getByTestId("pair-device-team-drawer")).toBeTruthy();
  expect(view.getByText("Alex phone")).toBeTruthy();
  expect(view.getByText("Sam tablet")).toBeTruthy();
  const promote = view.getByTestId("pair-device-team-promote-disabled");
  expect((promote as HTMLButtonElement).disabled).toBe(true);
  expect(view.getByText(/cannot be promoted/i)).toBeTruthy();
});

it("kicks and bans selected members after confirmation", async () => {
  const onKick = vi.fn(async () => {});
  const onBan = vi.fn(async () => {});
  const view = render(
    <TeamDrawer
      team={team}
      members={members}
      bans={emptyBans}
      busy={false}
      onClose={noop}
      onKick={onKick}
      onBan={onBan}
      onUnban={noopAsync}
      onDelete={noopAsync}
    />,
  );
  fireEvent.click(view.getByRole("checkbox", { name: "Alex phone · Field Notes" }));
  fireEvent.click(view.getByTestId("pair-device-team-kick"));
  await waitFor(() => expect(onKick).toHaveBeenCalledWith("team-1", ["device-1"]));
  expect(fixture.confirm).toHaveBeenCalled();
  fireEvent.click(view.getByRole("checkbox", { name: "Alex phone · Field Notes" }));
  fireEvent.click(view.getByRole("checkbox", { name: "Sam tablet · Field Notes" }));
  fireEvent.click(view.getByTestId("pair-device-team-ban"));
  await waitFor(() => expect(onBan).toHaveBeenCalledWith("team-1", ["device-1", "device-2"]));
});

it("does nothing without confirmation", async () => {
  fixture.confirm.mockResolvedValueOnce(false);
  const onKick = vi.fn(async () => {});
  const view = render(
    <TeamDrawer
      team={team}
      members={members}
      bans={emptyBans}
      busy={false}
      onClose={noop}
      onKick={onKick}
      onBan={noopAsync}
      onUnban={noopAsync}
      onDelete={noopAsync}
    />,
  );
  fireEvent.click(view.getByRole("checkbox", { name: "Alex phone · Field Notes" }));
  fireEvent.click(view.getByTestId("pair-device-team-kick"));
  await waitFor(() => expect(fixture.confirm).toHaveBeenCalled());
  expect(onKick).not.toHaveBeenCalled();
});

it("lists banned identities with escalation copy and offers unban", async () => {
  const onUnban = vi.fn(async () => {});
  const bans = [
    { publicKey: "key-team", label: "Alex phone", scope: "team" as const, teamId: "team-1" },
    { publicKey: "key-host", label: "Sam tablet", scope: "host" as const },
  ];
  const view = render(
    <TeamDrawer
      team={team}
      members={emptyMembers}
      bans={bans}
      busy={false}
      onClose={noop}
      onKick={noopAsync}
      onBan={noopAsync}
      onUnban={onUnban}
      onDelete={noopAsync}
    />,
  );
  expect(view.getByText("Alex phone")).toBeTruthy();
  expect(view.getByText("Team ban")).toBeTruthy();
  expect(view.getByText("Host-wide ban · every team")).toBeTruthy();
  expect(view.getByText(/escalates to a host-wide ban/i)).toBeTruthy();
  fireEvent.click(view.getByTestId("pair-device-team-unban-key-host"));
  await waitFor(() => expect(onUnban).toHaveBeenCalledWith(bans[1]));
});

it("deletes the team after confirmation", async () => {
  const onDelete = vi.fn(async () => {});
  const view = render(
    <TeamDrawer
      team={team}
      members={emptyMembers}
      bans={emptyBans}
      busy={false}
      onClose={noop}
      onKick={noopAsync}
      onBan={noopAsync}
      onUnban={noopAsync}
      onDelete={onDelete}
    />,
  );
  fireEvent.click(view.getByTestId("pair-device-team-delete"));
  await waitFor(() => expect(onDelete).toHaveBeenCalledWith("team-1"));
});
