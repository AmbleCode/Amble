/** @vitest-environment jsdom */
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import React, { useCallback } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const confirmation = vi.hoisted(() => vi.fn(async () => true));
const client = vi.hoisted(() => ({
  scheduleList: vi.fn(),
  schedulePause: vi.fn(),
  scheduleUpdate: vi.fn(),
}));

vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirmation }));
// Shared chat owns its own warning and tests it; nothing is shared in these removals.
vi.mock("@/features/conversations/workspace-share/close/index", () => ({
  confirmSharedProjectRemoval: async () => true,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => client, getHosts: () => [] }),
}));
vi.mock("@/projects/project-remove", () => ({
  getCurrentProjectRemoveReadiness: (input: { hosts: unknown }) => ({
    kind: "ready",
    targets: input.hosts,
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({
      sessions: {
        host: {
          projects: new Map([
            ["old", { projectId: "old", projectRootPath: "/work/old", projectKind: "git" }],
          ]),
          workspaces: new Map(),
        },
      },
    }),
  },
}));
// The sheet's own chrome has browser coverage; these tests own the choices and their outcome.
vi.mock("./sheet", async () => {
  const hooks = await import("react");
  const { Pressable, Text } = await import("react-native");
  return {
    ProjectRemovalSchedulesSheet: (props: {
      failedNames: string[];
      onChoose: (choice: { kind: "pause" | "keep" }) => void;
      onCancel: () => void;
    }) => {
      const { onChoose } = props;
      const pause = hooks.useCallback(() => onChoose({ kind: "pause" }), [onChoose]);
      const keep = hooks.useCallback(() => onChoose({ kind: "keep" }), [onChoose]);
      return (
        <>
          <Pressable testID="pause" onPress={pause} />
          <Pressable testID="keep" onPress={keep} />
          <Pressable testID="cancel" onPress={props.onCancel} />
          <Text testID="failed">{props.failedNames.join(",")}</Text>
        </>
      );
    },
  };
});

import { useConfirmProjectRemoval } from "./use-confirm-project-removal";

const dialog = { title: "Remove project?", message: "Remove it?" };
const nightly = {
  id: "nightly",
  name: "Nightly",
  status: "active",
  target: { type: "new-agent", config: { provider: "claude", cwd: "/work/old" } },
} as unknown as ScheduleSummary;

const outcome = vi.fn();

const hosts = [{ serverId: "host", projectId: "old" }];

function Harness() {
  const { confirmRemoval, scheduleSheet } = useConfirmProjectRemoval();
  const remove = useCallback(() => {
    void confirmRemoval({ projectName: "old", hosts, dialog }).then(outcome);
  }, [confirmRemoval]);
  return (
    <>
      <button type="button" data-testid="remove" onClick={remove} />
      {scheduleSheet}
    </>
  );
}

function listing(schedules: ScheduleSummary[]) {
  client.scheduleList.mockResolvedValue({ schedules, error: null });
}

async function openSheet() {
  listing([nightly]);
  const view = render(<Harness />);
  fireEvent.click(view.getByTestId("remove"));
  await view.findByTestId("pause");
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("useConfirmProjectRemoval", () => {
  it("keeps the ordinary prompt when no schedule uses the project", async () => {
    listing([]);
    const view = render(<Harness />);
    fireEvent.click(view.getByTestId("remove"));
    await waitFor(() => expect(outcome).toHaveBeenCalledWith(true));
    expect(confirmation).toHaveBeenCalledWith(dialog);
    expect(view.queryByTestId("pause")).toBeNull();
  });

  it("says so in the prompt when the schedules could not be checked", async () => {
    client.scheduleList.mockRejectedValue(new Error("offline"));
    const view = render(<Harness />);
    fireEvent.click(view.getByTestId("remove"));
    await waitFor(() => expect(outcome).toHaveBeenCalled());
    expect(confirmation).toHaveBeenCalledWith({
      ...dialog,
      message: "Remove it?\n\nprojectRemovalSchedules.checkFailed",
    });
  });

  it("pauses the schedules before confirming the removal", async () => {
    client.schedulePause.mockResolvedValue({ error: null });
    const view = await openSheet();
    await act(async () => {
      fireEvent.click(view.getByTestId("pause"));
    });
    expect(client.schedulePause).toHaveBeenCalledWith({ id: "nightly" });
    expect(outcome).toHaveBeenCalledWith(true);
    expect(confirmation).not.toHaveBeenCalled();
    expect(view.queryByTestId("pause")).toBeNull();
  });

  it("holds the removal and names the schedule that could not be paused", async () => {
    client.schedulePause.mockResolvedValue({ error: "busy" });
    const view = await openSheet();
    await act(async () => {
      fireEvent.click(view.getByTestId("pause"));
    });
    expect(view.getByTestId("failed").textContent).toBe("Nightly");
    expect(outcome).not.toHaveBeenCalled();
  });

  it("removes without touching schedules when asked to", async () => {
    const view = await openSheet();
    await act(async () => {
      fireEvent.click(view.getByTestId("keep"));
    });
    expect(outcome).toHaveBeenCalledWith(true);
    expect(client.schedulePause).not.toHaveBeenCalled();
    expect(client.scheduleUpdate).not.toHaveBeenCalled();
  });

  it("cancels the removal", async () => {
    const view = await openSheet();
    await act(async () => {
      fireEvent.click(view.getByTestId("cancel"));
    });
    expect(outcome).toHaveBeenCalledWith(false);
  });
});
