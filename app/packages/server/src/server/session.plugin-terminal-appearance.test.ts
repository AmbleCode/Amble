import { expect, test } from "vitest";
import { CLIENT_CAPS, type ClientCapability } from "@getpaseo/protocol/client-capabilities";
import { Session } from "./session.js";

const catalog = [
  { id: "ordinary" },
  {
    id: "terminal-appearance",
    requirements: {
      lyre: ">=0.1.8-test <0.2.0",
      capabilities: ["terminal-appearance-v1"],
    },
  },
];
interface CatalogClient {
  appVersion: string | null;
  delivery: { currentSource?: object };
  clientSources: Map<object, { appVersion: string | null; capabilities: Set<ClientCapability> }>;
  clientCapabilities: Set<ClientCapability>;
  pluginRuntime: { catalog(): typeof catalog };
  supports: Session["supports"];
  supportsForSource: Session["supportsForSource"];
  clientPluginCatalog(): typeof catalog;
}
const methods = Session.prototype as unknown as {
  clientPluginCatalog(this: CatalogClient): typeof catalog;
  assertClientPlugin(this: CatalogClient, id: string): void;
};
function client(version: string | null, capabilities: readonly ClientCapability[]): CatalogClient {
  return {
    appVersion: version,
    delivery: {},
    clientSources: new Map(),
    clientCapabilities: new Set(capabilities),
    pluginRuntime: { catalog: () => catalog },
    supports: Session.prototype.supports,
    supportsForSource: Session.prototype.supportsForSource,
    clientPluginCatalog: methods.clientPluginCatalog,
  };
}
const capable = [CLIENT_CAPS.pluginRequirementCapabilities, CLIENT_CAPS.pluginTerminalAppearance];

test.each([
  [null, capable],
  ["0.1.7", capable],
  ["0.1.8-test", []],
  ["0.1.8-test", [CLIENT_CAPS.pluginRequirementCapabilities]],
  ["0.1.8-test", [CLIENT_CAPS.pluginTerminalAppearance]],
  ["0.1.8-test", [CLIENT_CAPS.pluginRequirementCapabilities, CLIENT_CAPS.pluginDictationAudio]],
] as const)(
  "withholds appearance from unsupported %s clients and rejects their plugin calls",
  (version, caps) => {
    const current = client(version, caps);
    expect(current.clientPluginCatalog()).toEqual([catalog[0]]);
    expect(() => methods.assertClientPlugin.call(current, "terminal-appearance")).toThrow(
      "PLUGIN_CLIENT_INCOMPATIBLE",
    );
  },
);

test("only a viewing source with the explicit appearance bridge receives the actual plugin", () => {
  const current = client("0.1.8-test", capable);
  expect(current.clientPluginCatalog()).toEqual(catalog);
  expect(() => methods.assertClientPlugin.call(current, "terminal-appearance")).not.toThrow();
  const source = {};
  current.delivery.currentSource = source;
  current.clientSources.set(source, {
    appVersion: "0.1.8-test",
    capabilities: new Set([CLIENT_CAPS.pluginRequirementCapabilities]),
  });
  expect(current.clientPluginCatalog()).toEqual([catalog[0]]);
  expect(() => methods.assertClientPlugin.call(current, "terminal-appearance")).toThrow(
    "PLUGIN_CLIENT_INCOMPATIBLE",
  );
  current.clientSources.get(source)!.capabilities.add(CLIENT_CAPS.pluginTerminalAppearance);
  expect(current.clientPluginCatalog()).toEqual(catalog);
  current.clientSources.get(source)!.appVersion = "0.1.7";
  expect(current.clientPluginCatalog()).toEqual([catalog[0]]);
});
