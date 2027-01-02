import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DOWNLOAD_ADDRESS,
  DOWNLOAD_URL,
  INSTALL_METHODS,
  installSteps,
  type InstallMethod,
} from "./model";

function copiedText(method: InstallMethod, context = { canScan: false, onPhone: false }) {
  return installSteps(method, context).flatMap(({ detail }) =>
    detail?.kind === "copy" ? [detail.copies ?? detail.text] : [],
  );
}

/** Runs a command in an empty folder, with a `docker` that prints the arguments it was given. */
function runWithFakeDocker(command: string) {
  const cwd = mkdtempSync(path.join(tmpdir(), "amble-install-command-"));
  try {
    const script = `docker() { printf '%s\\n' "$@"; }\n${command}`;
    const { status, stdout } = spawnSync("sh", ["-c", script], { cwd, encoding: "utf8" });
    return { status, args: stdout.split("\n").filter(Boolean) };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

describe("install steps", () => {
  it("ends npm in the thing this app can pair with", () => {
    const last = (canScan: boolean, onPhone: boolean) =>
      installSteps("npm", { canScan, onPhone }).at(-1)?.textKey;
    expect(last(true, true)).toBe("welcomeInstall.npm.scanQrCode");
    expect(last(false, true)).toBe("welcomeInstall.npm.pasteLink");
    expect(last(false, false)).toBe("welcomeInstall.npm.pasteLink");
  });

  it("copies the npm commands as they are typed", () => {
    expect(copiedText("npm")).toEqual(["npm install -g @amblecode/cli", "amble onboard"]);
  });

  it("starts no container until the user replaces the password", () => {
    const [docker] = copiedText("docker");

    const untouched = runWithFakeDocker(docker);
    expect(untouched.status).not.toBe(0);
    expect(untouched.args).toEqual([]);

    const filledIn = runWithFakeDocker(docker.replace("<your-password>", "correct-horse"));
    expect(filledIn.status).toBe(0);
    expect(filledIn.args).toContain("AMBLE_PASSWORD=correct-horse");
    expect(filledIn.args.at(-1)).toBe("ghcr.io/amblecode/amble:latest-agents");
  });

  it("downloads on a computer and gives a phone the address to open elsewhere", () => {
    const install = (canScan: boolean, onPhone: boolean) =>
      installSteps("desktop", { canScan, onPhone })[0].detail;
    const address = { kind: "copy", text: DOWNLOAD_ADDRESS, copies: DOWNLOAD_URL };
    expect(install(false, false)).toEqual({ kind: "download" });
    expect(install(true, true)).toEqual(address);
    expect(install(false, true)).toEqual(address);
  });

  it("changes only the pairing and download steps between apps", () => {
    for (const method of INSTALL_METHODS) {
      const web = installSteps(method, { canScan: false, onPhone: false });
      const phone = installSteps(method, { canScan: true, onPhone: true });
      expect(phone).toHaveLength(web.length);
    }
  });
});
