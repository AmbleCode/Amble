import { afterEach, describe, expect, it } from "vitest";
import { OPERATOR_FEATURE_IDS } from "./catalogue.js";
import {
  disabledFeatureForRequest,
  initOperatorPolicy,
  resetOperatorPolicyForTests,
} from "./index.js";
import { loadDisabledFeatures } from "./load.js";
import { disabledFeaturesFromPolicy } from "./policy.js";

const ALL = OPERATOR_FEATURE_IDS;

describe("disabledFeaturesFromPolicy", () => {
  it("lists the ids the policy disables", () => {
    expect(disabledFeaturesFromPolicy({ version: 1, disabled: ["devices.pair"] })).toEqual([
      "devices.pair",
    ]);
    expect(disabledFeaturesFromPolicy({ version: 1 })).toEqual([]);
  });

  it.each([
    ["null", null],
    ["an array", []],
    ["a string", "devices.pair"],
    ["a wrong version", { version: 2 }],
    ["an unknown key", { version: 1, extra: true }],
    ["a non-array list", { version: 1, disabled: "devices.pair" }],
    ["an unknown id", { version: 1, disabled: ["devices.pair", "nope"] }],
    ["a non-string id", { version: 1, disabled: [1] }],
  ])("disables everything for %s", (_name, policy) => {
    expect(disabledFeaturesFromPolicy(policy)).toEqual(ALL);
  });
});

describe("loadDisabledFeatures", () => {
  it("disables nothing without a policy", async () => {
    expect(await loadDisabledFeatures({ env: {} })).toEqual([]);
    expect(await loadDisabledFeatures({ env: { AMBLE_FEATURES: "  " } })).toEqual([]);
  });

  it("reads inline JSON", async () => {
    const env = { AMBLE_FEATURES: '{"version":1,"disabled":["devices.pair"]}' };
    expect(await loadDisabledFeatures({ env })).toEqual(["devices.pair"]);
  });

  it("prefers the file over inline JSON", async () => {
    const result = await loadDisabledFeatures({
      env: { AMBLE_FEATURES: '{"version":1}', AMBLE_FEATURES_FILE: "/p.json" },
      readFile: async () => '{"version":1,"disabled":["devices.pair"]}',
    });
    expect(result).toEqual(["devices.pair"]);
  });

  it("disables everything when the value cannot be read or parsed", async () => {
    expect(await loadDisabledFeatures({ env: { AMBLE_FEATURES: "{" } })).toEqual(ALL);
    const unreadable = await loadDisabledFeatures({
      env: { AMBLE_FEATURES_FILE: "/missing.json" },
      readFile: async () => {
        throw new Error("ENOENT");
      },
    });
    expect(unreadable).toEqual(ALL);
  });
});

describe("disabledFeatureForRequest", () => {
  const saved = { inline: process.env.AMBLE_FEATURES, file: process.env.AMBLE_FEATURES_FILE };
  afterEach(() => {
    if (saved.inline === undefined) delete process.env.AMBLE_FEATURES;
    else process.env.AMBLE_FEATURES = saved.inline;
    if (saved.file === undefined) delete process.env.AMBLE_FEATURES_FILE;
    else process.env.AMBLE_FEATURES_FILE = saved.file;
    resetOperatorPolicyForTests();
  });

  it("refuses a catalogued request only while its feature is disabled", () => {
    delete process.env.AMBLE_FEATURES;
    resetOperatorPolicyForTests();
    expect(disabledFeatureForRequest("daemon.get_pairing_offer.request")).toBeNull();

    process.env.AMBLE_FEATURES = '{"version":1,"disabled":["devices.pair"]}';
    resetOperatorPolicyForTests();
    expect(disabledFeatureForRequest("daemon.get_pairing_offer.request")).toBe("devices.pair");
    expect(disabledFeatureForRequest("ping")).toBeNull();
  });

  it("keeps a file policy fully closed until it has been read", async () => {
    process.env.AMBLE_FEATURES_FILE = "/missing/policy.json";
    resetOperatorPolicyForTests();
    expect(disabledFeatureForRequest("daemon.get_pairing_offer.request")).toBe("devices.pair");
    await initOperatorPolicy({});
    expect(disabledFeatureForRequest("daemon.get_pairing_offer.request")).toBeNull();
  });
});
