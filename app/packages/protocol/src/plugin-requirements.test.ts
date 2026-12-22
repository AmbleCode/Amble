// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  assertPluginCompatibility,
  compatiblePluginCatalog,
  validatePluginRequirements,
} from "./plugin-requirements.js";

describe.each(["daemon", "app"] as const)("plugin requirements on %s", (runtime) => {
  it.each([null, "0.7.2", "0.8.0"])("provides topic help for rejected runtime %s", (version) => {
    expect(() =>
      assertPluginCompatibility({
        id: "test",
        requirements: { paseo: ">=0.9.0" },
        version,
        runtime,
      }),
    ).toThrow("https://www.amblecode.com/docs/troubleshooting.html#plugin-compatibility");
  });

  it("rejects legacy manifests on the first breaking release with migration instructions", () => {
    expect(() => assertPluginCompatibility({ id: "legacy", version: "0.8.0", runtime })).toThrow(
      /legacy.*<0\.8\.0.*0\.8\.0.*declare a compatible requirements\.paseo range/,
    );
  });

  it.each([
    [undefined, "0.7.2"],
    [">=0.8.0", "0.8.0"],
    [">=0.8.0", "0.8.0-beta.1"],
    [">=0.8.0", "1.0.0"],
    ["^0.8.0", "0.8.4"],
    [">=0.8.0-beta.1", "0.8.0-beta.2"],
    [">=0.8.0-beta.1", "0.8.0-beta.1"],
    [">=0.8.0-beta.1", "0.8.0"],
    ["^0.8.0 || ^0.9.0", "0.9.2+build.42"],
    // A Nightly is the next Stable patch plus a prerelease, so it meets ranges its Stable meets.
    [">=0.21.3", "0.21.4-nightly.20261215.1"],
    ["^0.21.0", "0.21.4-nightly.20261215.1"],
  ])("accepts %s on %s", (paseo, version) => {
    expect(() =>
      assertPluginCompatibility({ id: "test", requirements: { paseo }, version, runtime }),
    ).not.toThrow();
  });

  it.each([
    [undefined, "0.8.0-beta.1"],
    [undefined, "0.9.0"],
    [">=0.8.0", "0.7.2"],
    ["^0.8.0", "0.9.0"],
    ["<0.8.0", "0.8.0-beta.1"],
  ])("rejects %s on %s", (paseo, version) => {
    expect(() =>
      assertPluginCompatibility({ id: "test", requirements: { paseo }, version, runtime }),
    ).toThrow(`Your ${runtime} is ${version}`);
  });

  it.each(["", "   ", "latest", ">=potato", "0.8.0 nonsense"])(
    "rejects malformed range %s",
    (paseo) => {
      expect(() => validatePluginRequirements({ paseo })).toThrow("Invalid requirements.paseo");
    },
  );

  it("accepts requirements.amble as the Amble spelling of requirements.paseo", () => {
    expect(() =>
      assertPluginCompatibility({
        id: "test",
        requirements: { amble: ">=0.11.2 <0.12.0" },
        version: "0.11.5",
        runtime,
      }),
    ).not.toThrow();
    expect(() =>
      assertPluginCompatibility({
        id: "test",
        requirements: { amble: ">=0.11.2 <0.12.0" },
        version: "0.16.1",
        runtime,
      }),
    ).toThrow(/requires runtime >=0\.11\.2 <0\.12\.0/);
  });

  it("prefers requirements.amble over requirements.paseo when both are present", () => {
    expect(() =>
      assertPluginCompatibility({
        id: "test",
        requirements: { amble: ">=0.16.0", paseo: "<0.9.0" },
        version: "0.16.1",
        runtime,
      }),
    ).not.toThrow();
  });

  it("rejects a requirements.amble value that is not a semver range", () => {
    expect(() => validatePluginRequirements({ amble: "latest" })).toThrow(
      /Invalid requirements\.amble/,
    );
  });

  it.each([null, "unknown"])("fails closed when the runtime version is %s", (version) => {
    expect(() =>
      assertPluginCompatibility({
        id: "test",
        requirements: { paseo: "*" },
        version,
        runtime,
      }),
    ).toThrow(`${runtime} version is unknown`);
  });
});

it("keeps SDK, product and capability checks independent", () => {
  const base = {
    id: "amble-teams",
    requirements: {
      paseo: ">=0.11.0-beta.3",
      lyre: ">=0.1.7 <0.2.0",
      capabilities: ["teams-storage-v1"],
    },
    version: "0.11.0-beta.3",
    productVersion: "0.1.7",
    capabilities: ["teams-storage-v1"],
    runtime: "daemon" as const,
  };
  expect(() => assertPluginCompatibility(base)).not.toThrow();
  for (const productVersion of [null, "0.1.6", "0.1.7-beta.1", "0.11.0-beta.3"])
    expect(() => assertPluginCompatibility({ ...base, productVersion })).toThrow(
      "PLUGIN_PRODUCT_INCOMPATIBLE",
    );
  expect(() => assertPluginCompatibility({ ...base, capabilities: [] })).toThrow(
    "PLUGIN_CAPABILITY_UNAVAILABLE",
  );
  expect(() => validatePluginRequirements({ lyre: "latest" })).toThrow(
    "PLUGIN_PRODUCT_REQUIREMENTS_INVALID",
  );
});

it("accepts a prerelease product build inside the declared range", () => {
  const base = {
    id: "video-editor",
    requirements: { paseo: ">=0.11.2 <0.12.0", lyre: ">=0.1.9 <0.3.0" },
    version: "0.11.2",
    runtime: "daemon" as const,
  };
  for (const productVersion of ["0.1.11-test", "0.2.0-test", "0.1.9"])
    expect(() => assertPluginCompatibility({ ...base, productVersion })).not.toThrow();
  for (const productVersion of ["0.1.9-test", "0.1.8", "0.3.0", "0.3.0-test", "0.3.0-0"])
    expect(() => assertPluginCompatibility({ ...base, productVersion })).toThrow(
      "PLUGIN_PRODUCT_INCOMPATIBLE",
    );
});

it("withholds new extension code from old or unknown clients and preserves ordinary plugins", () => {
  const catalog = [
    { id: "ordinary" },
    { id: "teams", requirements: { lyre: ">=0.1.7 <0.2.0", capabilities: ["teams-storage-v1"] } },
  ];
  expect(compatiblePluginCatalog(catalog, "0.1.6", ["teams-storage-v1"])).toEqual([catalog[0]]);
  expect(compatiblePluginCatalog(catalog, null, ["teams-storage-v1"])).toEqual([catalog[0]]);
  expect(compatiblePluginCatalog(catalog, "0.1.7", [])).toEqual([catalog[0]]);
  expect(compatiblePluginCatalog(catalog, "0.1.7", ["teams-storage-v1"])).toEqual(catalog);
});

it("requires actual capabilities from same-product-version peers for v0.1.6 extensions", () => {
  const catalog = [
    { id: "ordinary" },
    { id: "teams", requirements: { lyre: ">=0.1.6 <0.2.0", capabilities: ["teams-storage-v1"] } },
    { id: "context", requirements: { lyre: ">=0.1.6 <0.2.0", capabilities: ["context-links-v1"] } },
  ];
  expect(compatiblePluginCatalog(catalog, "0.1.6", [])).toEqual([catalog[0]]);
  expect(compatiblePluginCatalog(catalog, "0.1.6", ["teams-storage-v1"])).toEqual(
    catalog.slice(0, 2),
  );
  expect(
    compatiblePluginCatalog(catalog, "0.1.6", ["teams-storage-v1", "context-links-v1"]),
  ).toEqual(catalog);
  expect(
    compatiblePluginCatalog(catalog, "0.1.5", ["teams-storage-v1", "context-links-v1"]),
  ).toEqual([catalog[0]]);
});

it("does not infer People support from beta.100 Teams and Context support", () => {
  const entry = {
    id: "amble-teams",
    requirements: { lyre: ">=0.1.6 <0.2.0", capabilities: ["teams-storage-v1", "teams-people-v1"] },
  };
  expect(
    compatiblePluginCatalog([entry], "0.1.6", ["teams-storage-v1", "context-links-v1"]),
  ).toEqual([]);
  expect(
    compatiblePluginCatalog([entry], "0.1.6", ["teams-storage-v1", "teams-people-v1"]),
  ).toEqual([entry]);
  expect(
    compatiblePluginCatalog([entry], "0.1.5", ["teams-storage-v1", "teams-people-v1"]),
  ).toEqual([]);
});

// Modified by Amble: compatibility errors name the runtime and say what to do (Amble's wording).
describe("requirements.app", () => {
  const requirements = { paseo: ">=0.18.2", app: ">=0.10.0" };

  it("is the range the app checks when both keys are set", () => {
    const check = (version: string) =>
      assertPluginCompatibility({ id: "test", requirements, version, runtime: "app" });
    expect(() => check("0.10.0")).not.toThrow();
    expect(() => check("0.9.0")).toThrow(
      'Plugin "test" requires app runtime >=0.10.0. Your app is 0.9.0.',
    );
  });

  it("is ignored by the daemon, which checks requirements.paseo", () => {
    const check = (version: string) =>
      assertPluginCompatibility({ id: "test", requirements, version, runtime: "daemon" });
    expect(() => check("0.18.2")).not.toThrow();
    expect(() => check("0.10.0")).toThrow("requires runtime >=0.18.2. Your daemon is 0.10.0.");
  });

  it("reports the Amble productVersion instead of the internal foundation version in runtime errors", () => {
    expect(() =>
      assertPluginCompatibility({
        id: "video-editor",
        requirements: { paseo: ">=0.11.2 <0.12.0" },
        version: "0.19.0-beta.1",
        productVersion: "0.2.5",
        runtime: "daemon",
      }),
    ).toThrow("Your daemon is 0.2.5.");
  });

  it("rejects a malformed range", () => {
    expect(() => validatePluginRequirements({ paseo: ">=0.8.0", app: "latest" })).toThrow(
      "Invalid requirements.app",
    );
  });
});

describe("requirements.app", () => {
  const requirements = { paseo: ">=0.18.2", app: ">=0.10.0" };

  it("is the range the app checks when both keys are set", () => {
    const check = (version: string) =>
      assertPluginCompatibility({ id: "test", requirements, version, runtime: "app" });
    expect(() => check("0.10.0")).not.toThrow();
    expect(() => check("0.9.0")).toThrow(
      'Plugin "test" requires Paseo app >=0.10.0. Your app is 0.9.0.',
    );
  });

  it("is ignored by the daemon, which checks requirements.paseo", () => {
    const check = (version: string) =>
      assertPluginCompatibility({ id: "test", requirements, version, runtime: "daemon" });
    expect(() => check("0.18.2")).not.toThrow();
    expect(() => check("0.10.0")).toThrow("requires Paseo >=0.18.2");
  });

  it("rejects a malformed range", () => {
    expect(() => validatePluginRequirements({ paseo: ">=0.8.0", app: "latest" })).toThrow(
      "Invalid requirements.app",
    );
  });
});
