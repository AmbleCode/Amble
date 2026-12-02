import { expect, test, vi } from "vitest";
import { createWebSetupLauncher } from "./web-setup-terminal.js";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";

vi.mock("./web-tool-launch.js", () => ({
  resolveWebToolLaunch: (command: string, env: Record<string, string>) => ({
    command: `/official/${command}`,
    args: [],
    env,
  }),
}));

function harness() {
  let exitListener: ((info: { exitCode: number | null }) => void) | undefined;
  const terminal = {
    id: "owned-terminal",
    getExitInfo: () => null,
    onExit: vi.fn((listener) => {
      exitListener = listener;
      return vi.fn();
    }),
  };
  const create = vi.fn().mockResolvedValue(terminal);
  const kill = vi.fn();
  const terminals = { createTerminal: create, killTerminal: kill } as unknown as Pick<
    TerminalManager,
    "createTerminal" | "killTerminal"
  >;
  return { terminals, create, kill, exit: (code: number) => exitListener?.({ exitCode: code }) };
}

test("the existing terminal owner receives a resolved CLI, fixed args and a registered workspace", async () => {
  const h = harness();
  const launch = createWebSetupLauncher(
    h.terminals,
    async () => "workspace",
    { PATH: "/tools" },
    () => true,
  );
  const process = await launch({
    cwd: "/host-home",
    projectCwd: "/project",
    command: "vercel",
    args: ["login"],
    name: "Vercel: Sign in",
    env: { VERCEL_TOKEN: undefined, CI: undefined },
  });
  expect(h.create).toHaveBeenCalledWith(
    expect.objectContaining({
      cwd: "/host-home",
      workspaceId: "workspace",
      command: "/official/vercel",
      args: ["login"],
      env: expect.objectContaining({ VERCEL_TOKEN: "", CI: "" }),
    }),
  );
  const finish = vi.fn();
  process.onExit(finish);
  h.exit(0);
  expect(finish).toHaveBeenCalledWith(0);
  process.cancel();
  expect(h.kill).toHaveBeenCalledWith("owned-terminal");
});

test("an unavailable workspace or revoked access never creates a terminal", async () => {
  const h = harness();
  const input = {
    cwd: "/project",
    projectCwd: "/project",
    command: "railway",
    args: ["link"],
    name: "Railway",
    env: {},
  };
  await expect(
    createWebSetupLauncher(
      h.terminals,
      async () => null,
      {},
      () => true,
    )(input),
  ).rejects.toThrow(/workspace/);
  await expect(
    createWebSetupLauncher(
      h.terminals,
      async () => "workspace",
      {},
      () => false,
    )(input),
  ).rejects.toThrow(/access changed/);
  expect(h.create).not.toHaveBeenCalled();
});
