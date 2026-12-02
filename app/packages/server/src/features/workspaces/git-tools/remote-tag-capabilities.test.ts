import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "../../../server/websocket-server.js";
import { Session } from "../../../server/session.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import { freezeGitToolsQualification, gitToolsReleaseAllows } from "./index.js";

test.each(["remoteTagProtection", "remoteTagDeletion"] as const)(
  "%s negotiation requires its independent frozen qualification and actual current Session ports",
  (family) => {
    const input = { [family]: true },
      qualification = freezeGitToolsQualification(input);
    input[family] = false;
    const session: Session = Object.create(Session.prototype);
    Object.assign(session, {
      gitToolsQualification: qualification,
      authorization: new SessionAuthorization(["daemon.manage", "workspace.write"]),
      gitToolsGeneration: 1,
      projectRegistry: {
        readRemoteTagProtection: () => {},
        compareAndSetRemoteTagProtection: () => {},
        subscribeToMutations: () => {},
      },
      workspaceRegistry: { subscribeToMutations: () => {} },
      isRemote: false,
      isCleanedUp: false,
    });
    const pinAuthority = () =>
      Object.assign(session, {
        gitToolsAuthority: Reflect.apply(
          Reflect.get(session, "gitAuthorityFingerprint"),
          session,
          [],
        ),
      });
    pinAuthority();
    const server = Object.create(VoiceAssistantWebSocketServer.prototype);
    Object.assign(server, { gitToolsQualification: qualification });
    const features = () =>
      Reflect.apply(Reflect.get(server, "gitToolsFeatures"), server, [session]);
    const selected =
      family === "remoteTagProtection"
        ? "gitToolsRemoteTagProtection"
        : "gitToolsRemoteTagDeletion";
    const other =
      family === "remoteTagProtection"
        ? "gitToolsRemoteTagDeletion"
        : "gitToolsRemoteTagProtection";
    expect(features()[selected]).toBe(true);
    expect(features()[other]).toBe(false);
    expect(features().gitToolsRemoteProtection).toBe(false);
    expect(features().gitToolsRemoteBranchDeletion).toBe(false);
    expect(gitToolsReleaseAllows("remoteTagDelete", qualification)).toBe(false);
    expect(
      gitToolsReleaseAllows("remotePublicationPreview", qualification, "remoteTagDelete"),
    ).toBe(false);
    const projects = Reflect.get(session, "projectRegistry");
    for (const port of [
      "readRemoteTagProtection",
      "compareAndSetRemoteTagProtection",
      "subscribeToMutations",
    ]) {
      Object.assign(session, { projectRegistry: { ...projects, [port]: undefined } });
      expect(features()[selected]).toBe(false);
    }
    Object.assign(session, { projectRegistry: projects, workspaceRegistry: {} });
    expect(features()[selected]).toBe(false);
    Object.assign(session, {
      workspaceRegistry: { subscribeToMutations: () => {} },
      viewerDesktop: {},
    });
    expect(features()[selected]).toBe(false);
    Object.assign(session, {
      viewerDesktop: undefined,
      gitToolsAuthority: "retired-authority",
      gitToolsGeneration: 2,
    });
    expect(features()[selected]).toBe(false);
    pinAuthority();
    expect(features()[selected]).toBe(true);
    Object.assign(session, {
      isRemote: true,
      principalId: "owner",
      revalidatePrincipal: () => ({ permissions: ["daemon.manage", "workspace.write"] }),
    });
    pinAuthority();
    expect(features()[selected]).toBe(true);
    Object.assign(session, { revalidatePrincipal: () => null });
    expect(features()[selected]).toBe(false);
    Object.assign(session, { isRemote: false, isCleanedUp: true });
    expect(features()[selected]).toBe(false);
  },
);
