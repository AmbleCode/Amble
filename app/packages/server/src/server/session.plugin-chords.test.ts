import { expect, test } from "vitest";
import { CLIENT_CAPS, type ClientCapability } from "@getpaseo/protocol/client-capabilities";
import { Session } from "./session.js";

const catalog = [
  { id: "ordinary" },
  { id: "chords", requirements: { capabilities: ["chords-v1"] } },
];
test("uses the actual Chords wire capability, never an undefined fixture key", () => {
  expect(CLIENT_CAPS.pluginChords).toBe("plugin_chords_v1");
});
interface Client {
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
  clientPluginCatalog(this: Client): typeof catalog;
  assertClientPlugin(this: Client, id: string): void;
};
function client(capabilities: ClientCapability[]): Client {
  return {
    appVersion: "0.1.9",
    delivery: {},
    clientSources: new Map(),
    clientCapabilities: new Set(capabilities),
    pluginRuntime: { catalog: () => catalog },
    supports: Session.prototype.supports,
    supportsForSource: Session.prototype.supportsForSource,
    clientPluginCatalog: methods.clientPluginCatalog,
  };
}
test.each([
  [],
  [CLIENT_CAPS.pluginRequirementCapabilities],
  [CLIENT_CAPS.pluginChords],
  [CLIENT_CAPS.pluginRequirementCapabilities, CLIENT_CAPS.pluginTerminalAppearance],
])("withholds Chords and rejects invocation without both client gates: %j", (...capabilities) => {
  const current = client(capabilities);
  expect(current.clientPluginCatalog()).toEqual([catalog[0]]);
  expect(() => methods.assertClientPlugin.call(current, "chords")).toThrow(
    "PLUGIN_CLIENT_INCOMPATIBLE",
  );
});
test("the actual delivery source must explicitly advertise the Chords bridge", () => {
  const caps = [CLIENT_CAPS.pluginRequirementCapabilities, CLIENT_CAPS.pluginChords];
  const current = client(caps);
  expect(current.clientPluginCatalog()).toEqual(catalog);
  const source = {};
  current.delivery.currentSource = source;
  current.clientSources.set(source, {
    appVersion: "0.1.9",
    capabilities: new Set([CLIENT_CAPS.pluginRequirementCapabilities]),
  });
  expect(current.clientPluginCatalog()).toEqual([catalog[0]]);
  current.clientSources.get(source)!.capabilities.add(CLIENT_CAPS.pluginChords);
  expect(current.clientPluginCatalog()).toEqual(catalog);
});
