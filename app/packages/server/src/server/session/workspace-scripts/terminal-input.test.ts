import { expect, test } from "vitest";
import { workspaceScriptInput } from "./terminal-input.js";

test("Windows services terminate their owned shell after the command", () => {
  expect(
    workspaceScriptInput({ command: 'node "app server.mjs"', service: true, platform: "win32" }),
  ).toBe('node "app server.mjs" & exit\r');
});

test("ordinary Windows scripts retain the reusable terminal", () => {
  expect(
    workspaceScriptInput({ command: "npm run build", service: false, platform: "win32" }),
  ).toBe("npm run build\r");
});

test.each(["linux", "darwin"] as const)(
  "ends a %s service's shell with the command",
  (platform) => {
    expect(workspaceScriptInput({ command: "npm run dev", service: true, platform })).toBe(
      "npm run dev; exit\r",
    );
  },
);

test.each(["/bin/bash", "/bin/sh"])("reports a finished script's exit code from %s", (shell) => {
  expect(
    workspaceScriptInput({ command: "npm test;", service: false, platform: "linux", shell }),
  ).toBe(`npm test; printf '\\033]633;D;%s\\007' "$?"\r`);
});

test("uses fish's status variable and leaves zsh to its integration", () => {
  const script = { command: "npm test", service: false, platform: "linux" } as const;
  expect(workspaceScriptInput({ ...script, shell: "/usr/bin/fish" })).toContain("$status");
  expect(workspaceScriptInput({ ...script, shell: "/bin/zsh" })).toBe("npm test\r");
});

test("leaves a command put in the background as written", () => {
  expect(workspaceScriptInput({ command: "npm run dev &", service: true, platform: "linux" })).toBe(
    "npm run dev &\r",
  );
});
