import { expect, test } from "vitest";
import { durableLocalOwnerMessage, durableLocalOwnerTurn } from "./index.js";

const owner = {
  remote: false,
  agentMessage: false,
  manager: false,
  remoteInference: false,
  foreignExecution: false,
  permits: (_permission: string) => true,
};
const message = {
  remote: false,
  managerAdmission: false,
  remoteProvider: false,
  agent: {},
  permits: owner.permits,
};

test("Session observations require an ordinary human target and full owner authority", () => {
  expect(durableLocalOwnerMessage(message)).toBe(true);
  expect(durableLocalOwnerMessage({ ...message, sourceAgentId: "another-agent" })).toBeUndefined();
  expect(durableLocalOwnerMessage({ ...message, taskMode: "manager" })).toBeUndefined();
  expect(durableLocalOwnerMessage({ ...message, agent: undefined })).toBeUndefined();
  expect(durableLocalOwnerMessage({ ...message, agent: { internal: true } })).toBeUndefined();
  expect(
    durableLocalOwnerMessage({ ...message, agent: { owner: { kind: "daemon" } } }),
  ).toBeUndefined();
  expect(
    durableLocalOwnerMessage({ ...message, agent: { crossHostLocalWorker: true } }),
  ).toBeUndefined();
  expect(
    durableLocalOwnerMessage({ ...message, agent: { config: { remoteInference: true } } }),
  ).toBeUndefined();
});

test("only an ordinary full local-owner turn gets durable provenance", () => {
  expect(durableLocalOwnerTurn(owner)).toBe(true);
});

test.each(["remote", "agentMessage", "manager", "remoteInference", "foreignExecution"] as const)(
  "%s admission retains session or original actor authority",
  (key) => {
    expect(durableLocalOwnerTurn({ ...owner, [key]: true })).toBeUndefined();
  },
);

test.each(["daemon.manage", "automation.manage", "workspace.write"])(
  "missing %s cannot authorize durable local work",
  (denied) => {
    expect(
      durableLocalOwnerTurn({ ...owner, permits: (permission) => permission !== denied }),
    ).toBeUndefined();
  },
);
