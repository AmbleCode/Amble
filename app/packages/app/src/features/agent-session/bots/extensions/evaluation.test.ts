import { expect, test } from "vitest";
import { runPluginClientBundle, type PluginClientRuntime } from "@/plugins/evaluate";
import { chordsContributionRegistry } from "./bridge";

const runtime = {
  people: {
    useAccount: () => ({ phase: "unavailable", scope: null, userId: null, active: false }),
  },
  paseo: {},
  rpc: async () => undefined,
} as unknown as PluginClientRuntime;
const registration = `bridge.registerChordsContribution({kind:"quick-action",id:"action",label:"Draft",icon:"List",promptDraft:"Unsent"});`;

test.each(["@lyre/plugin/client/chords", "@getpaseo/plugin/client/chords"])(
  "evaluates %s with installation-bound registration and automatic cleanup",
  async (module) => {
    const bundle = `(function(require) { const bridge = require(${JSON.stringify(module)});
      return { default() { ${registration} return function() {}; } }; })`;
    const first = runPluginClientBundle(
      { serverId: "first", pluginId: "chords-evaluation" },
      bundle,
      runtime,
      undefined,
      "first",
    );
    const second = runPluginClientBundle(
      { serverId: "second", pluginId: "chords-evaluation" },
      bundle,
      runtime,
      undefined,
      "second",
    );
    try {
      expect(
        chordsContributionRegistry
          .getSnapshot()
          .map((entry) => entry.owner.serverId)
          .sort(),
      ).toEqual(["first", "second"]);
      await first.cleanup();
      expect(chordsContributionRegistry.getSnapshot().map((entry) => entry.owner.serverId)).toEqual(
        ["second"],
      );
    } finally {
      await first.cleanup();
      await second.cleanup();
    }
    expect(chordsContributionRegistry.getSnapshot()).toEqual([]);
  },
);

test.each(["factory", "setup", "exports"])("cleans registrations when %s throws", (phase) => {
  const body = `${registration} throw new Error("failure");`;
  let factoryBody = `return { default() { ${body} } };`;
  if (phase === "factory") factoryBody = body;
  if (phase === "exports")
    factoryBody = `${registration} return { get default() { throw new Error("failure"); } };`;
  const bundle = `(function(require) { const bridge = require("@lyre/plugin/client/chords");
    ${factoryBody} })`;
  expect(() =>
    runPluginClientBundle(
      { serverId: "computer", pluginId: "chords-failed" },
      bundle,
      runtime,
      undefined,
      "computer",
    ),
  ).toThrow("failure");
  expect(chordsContributionRegistry.getSnapshot()).toEqual([]);
});
