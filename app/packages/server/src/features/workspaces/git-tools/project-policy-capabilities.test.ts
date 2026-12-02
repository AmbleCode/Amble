import { expect, test } from "vitest";
import { Session } from "../../../server/session.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import { VoiceAssistantWebSocketServer } from "../../../server/websocket-server.js";
import { freezeGitToolsQualification, gitToolsReleaseAllows } from "./index.js";
test("local negotiation requires independent immutable qualification and actual Owner/lifecycle availability", () => {
  const input = { projectGitPolicy: true },
    selected = freezeGitToolsQualification(input);
  input.projectGitPolicy = false;
  expect(Object.isFrozen(selected)).toBe(true);
  expect(gitToolsReleaseAllows("projectGitPolicySet", selected)).toBe(true);
  for (const kind of [
    "remoteProtectionSet",
    "remoteBranchDeleteReviewed",
    "tagPublish",
    "replayStart",
  ])
    expect(gitToolsReleaseAllows(kind, selected)).toBe(false);
  expect(gitToolsReleaseAllows("projectGitPolicySet")).toBe(false);
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  Object.assign(server, { gitToolsQualification: selected });
  const features = (permitted: boolean, available?: boolean) =>
    Reflect.apply(Reflect.get(server, "gitToolsFeatures"), server, [
      {
        allowsPermission: () => permitted,
        gitToolsProjectGitPolicyAvailable: available === undefined ? undefined : () => available,
      },
    ]);
  expect(features(true, true).gitToolsProjectGitPolicy).toBe(true);
  for (const [permitted, available] of [
    [false, true],
    [true, false],
    [true, undefined],
  ] as const)
    expect(features(permitted, available).gitToolsProjectGitPolicy).toBe(false);
  Object.assign(server, { gitToolsQualification: freezeGitToolsQualification() });
  expect(features(true, true).gitToolsProjectGitPolicy).toBe(false);
});
test("actual Session withdraws local management for missing ports, Owner, viewer, revoked authority and stale generation", () => {
  const session: Session = Object.create(Session.prototype),
    authorization = new SessionAuthorization(["daemon.manage", "workspace.write"]);
  const projects = {
    readGitPolicy: () => {},
    compareAndSetGitPolicy: () => {},
    subscribeToMutations: () => {},
  };
  Object.assign(session, {
    gitToolsQualification: freezeGitToolsQualification({ projectGitPolicy: true }),
    authorization,
    gitToolsGeneration: 1,
    projectRegistry: projects,
    workspaceRegistry: { subscribeToMutations: () => {} },
    isRemote: false,
    isCleanedUp: false,
  });
  const pin = () =>
    Object.assign(session, {
      gitToolsAuthority: Reflect.apply(
        Reflect.get(session, "gitAuthorityFingerprint"),
        session,
        [],
      ),
    });
  pin();
  expect(session.gitToolsProjectGitPolicyAvailable()).toBe(true);
  Object.assign(session, { projectRegistry: { ...projects, compareAndSetGitPolicy: undefined } });
  expect(session.gitToolsProjectGitPolicyAvailable()).toBe(false);
  Object.assign(session, { projectRegistry: projects, viewerDesktop: {} });
  expect(session.gitToolsProjectGitPolicyAvailable()).toBe(false);
  Object.assign(session, { viewerDesktop: undefined });
  authorization.replacePermissions(["workspace.write"]);
  pin();
  expect(session.gitToolsProjectGitPolicyAvailable()).toBe(false);
  authorization.replacePermissions(["daemon.manage", "workspace.write"]);
  pin();
  expect(session.gitToolsProjectGitPolicyAvailable()).toBe(true);
  Object.assign(session, { gitToolsAuthority: "retired" });
  expect(session.gitToolsProjectGitPolicyAvailable()).toBe(false);
  pin();
  Object.assign(session, { isCleanedUp: true });
  expect(session.gitToolsProjectGitPolicyAvailable()).toBe(false);
});
