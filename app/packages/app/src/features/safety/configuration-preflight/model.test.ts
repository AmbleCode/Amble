import { expect, test } from "vitest";
import {
  openConfigurationPreflight,
  type ConfigurationPreflightResult,
  type ConfigurationSnapshot,
} from "./model";
const snapshot: ConfigurationSnapshot = {
  kind: "mcp",
  source: "selected-draft",
  version: "1",
  files: [{ path: "mcp.json", content: "{}" }],
  inventoryComplete: true,
};
const result: ConfigurationPreflightResult = {
  version: 1,
  status: "complete",
  diagnostic: null,
  binding: "digest",
  sourceDigest: "source",
  findings: [],
  filesScanned: 1,
  bytesScanned: 2,
  staticOnly: true,
  executionAuthorized: false,
};
test("changed package versions and hidden scopes reject late static findings", async () => {
  let resolve!: (value: ConfigurationPreflightResult) => void;
  const port = {
    inspect: () =>
      new Promise<ConfigurationPreflightResult>((done) => {
        resolve = done;
      }),
  };
  const model = openConfigurationPreflight();
  model.configure({ port, snapshot, active: true });
  const pending = model.inspect();
  model.configure({ port, snapshot: { ...snapshot, version: "2" }, active: true });
  resolve(result);
  await pending;
  expect(model.getState().result).toBeNull();
  model.configure({ port: { inspect: async () => result }, snapshot, active: true });
  await model.inspect();
  expect(model.getState().result).toEqual(result);
  model.configure({ port: null, snapshot, active: false });
  expect(model.getState().result).toBeNull();
});
test("scan failures are unavailable and do not create an execution receipt", async () => {
  const model = openConfigurationPreflight();
  model.configure({
    port: {
      inspect: async () => {
        throw new Error("secret-command-content");
      },
    },
    snapshot,
    active: true,
  });
  await model.inspect();
  expect(model.getState().error).toBe("CONFIGURATION_PREFLIGHT_UNAVAILABLE");
  expect(JSON.stringify(model.getState())).not.toContain("secret-command-content");
});
