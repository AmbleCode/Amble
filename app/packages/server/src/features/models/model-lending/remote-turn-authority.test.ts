import { describe, expect, it, vi } from "vitest";
import { assertRemoteTurnAuthority, type RemoteTurnAuthority } from "./remote-turn-authority.js";

const OWNER = ["workspace.read", "workspace.write", "daemon.manage"];
const CHATS_ONLY = ["workspace.read", "workspace.write"];

function input(overrides: Partial<RemoteTurnAuthority> = {}): RemoteTurnAuthority {
  return {
    provider: "claude",
    definition: (id) =>
      id === "claude" || id === "cli-account-1"
        ? { cliAccountSource: "claude", derivedFromProviderId: "claude" }
        : undefined,
    principalId: "device-1",
    revalidate: () => ({ permissions: OWNER }),
    admittedToManage: true,
    hubExecution: false,
    ...overrides,
  };
}

describe("assertRemoteTurnAuthority", () => {
  it("lets an owner device use the owner's personal Claude account", () => {
    expect(() => assertRemoteTurnAuthority(input())).not.toThrow();
    expect(() => assertRemoteTurnAuthority(input({ provider: "cli-account-1" }))).not.toThrow();
  });

  it("lets an owner device send to a chat whose provider this computer does not list yet", () => {
    expect(() => assertRemoteTurnAuthority(input({ provider: "cli-account-new" }))).not.toThrow();
  });

  it("still refuses a device without host management, and says why", () => {
    const onDenied = vi.fn();
    expect(() =>
      assertRemoteTurnAuthority(
        input({
          admittedToManage: false,
          revalidate: () => ({ permissions: CHATS_ONLY }),
          onDenied,
        }),
      ),
    ).toThrow("REMOTE_MODEL_DENIED");
    expect(onDenied).toHaveBeenCalledWith({
      provider: "claude",
      knownProvider: true,
      policy: "owner-only",
      admittedToManage: false,
      principalHasManage: false,
    });
  });

  it("still refuses an unlisted provider for a device without host management", () => {
    expect(() =>
      assertRemoteTurnAuthority(
        input({
          provider: "cli-account-new",
          admittedToManage: false,
          revalidate: () => ({ permissions: CHATS_ONLY }),
        }),
      ),
    ).toThrow("REMOTE_MODEL_DENIED");
  });

  it("refuses when the saved pairing no longer holds management, even if the connection did", () => {
    expect(() =>
      assertRemoteTurnAuthority(input({ revalidate: () => ({ permissions: CHATS_ONLY }) })),
    ).toThrow("REMOTE_MODEL_DENIED");
  });

  it("never offers a personal code-plan account to another computer", () => {
    expect(() =>
      assertRemoteTurnAuthority(
        input({
          provider: "kimi",
          definition: () => ({ cliAccountSource: "claude", cliAccountService: "kimi-coding" }),
        }),
      ),
    ).toThrow("REMOTE_MODEL_DENIED");
  });
});
