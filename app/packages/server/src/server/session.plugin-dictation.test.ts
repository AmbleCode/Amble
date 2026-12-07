import { expect, test } from "vitest";
import { CLIENT_CAPS, type ClientCapability } from "@getpaseo/protocol/client-capabilities";
import { Session } from "./session.js";

const catalog = [
  { id: "ordinary" },
  {
    id: "dictation",
    requirements: { lyre: ">=0.1.7 <0.2.0", capabilities: ["plugin-dictation-audio-v1"] },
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
}
// Exercise the actual Session catalog and source-capability methods without
// constructing a host, filesystem, plugin runtime or provider.
const selectCatalog = (
  Session.prototype as unknown as {
    clientPluginCatalog(this: CatalogClient): typeof catalog;
  }
).clientPluginCatalog;
function client(appVersion: string | null, capabilities: ClientCapability[]): CatalogClient {
  return {
    appVersion,
    delivery: {},
    clientSources: new Map(),
    clientCapabilities: new Set(capabilities),
    pluginRuntime: { catalog: () => catalog },
    supports: Session.prototype.supports,
    supportsForSource: Session.prototype.supportsForSource,
  };
}
const admitted = [CLIENT_CAPS.pluginRequirementCapabilities, CLIENT_CAPS.pluginDictationAudio];

test.each([
  ["0.1.6", admitted],
  [null, admitted],
  ["0.1.7", [CLIENT_CAPS.pluginRequirementCapabilities]],
  ["0.1.7", [CLIENT_CAPS.pluginDictationAudio]],
] as const)(
  "withholds dictation from incompatible %s clients but retains ordinary plugins",
  (version, caps) => {
    expect(selectCatalog.call(client(version, [...caps]))).toEqual([catalog[0]]);
  },
);

test("admits dictation only for the current source's explicit microphone capability", () => {
  const current = client("0.1.7", admitted);
  expect(selectCatalog.call(current)).toEqual(catalog);
  const source = {};
  current.delivery.currentSource = source;
  current.clientSources.set(source, {
    appVersion: "0.1.7",
    capabilities: new Set([CLIENT_CAPS.pluginRequirementCapabilities]),
  });
  expect(selectCatalog.call(current)).toEqual([catalog[0]]);
  current.clientSources.get(source)!.capabilities.add(CLIENT_CAPS.pluginDictationAudio);
  expect(selectCatalog.call(current)).toEqual(catalog);
});
