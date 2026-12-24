// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createRequire } from "node:module";
import * as pluginSharedRuntime from "@amble/plugin";
import * as pluginProviderRuntime from "@amble/plugin/server/provider";
import * as pluginAcpRuntime from "@amble/plugin/server/acp";
import * as pluginUsageRuntime from "@amble/plugin/server/usage";
import * as pluginServerRuntime from "@amble/plugin/server";
import type { PluginServerContribution } from "@amble/plugin/server";
import * as zod from "zod";
import { canonicalPluginSdkSpecifier } from "@amble/plugin/sdk-names";
import { isPluginClientOnlySdkSpecifier } from "./plugin-sdk-specifiers.js";

const nodeRequire = createRequire(import.meta.url);

function runtimeRequire(requested: string): unknown {
  const name = canonicalPluginSdkSpecifier(requested);
  if (isPluginClientOnlySdkSpecifier(name)) {
    throw new Error(`${name} is available only in plugin client code`);
  }
  if (name === "@amble/plugin") return pluginSharedRuntime;
  if (name === "@amble/plugin/server") return pluginServerRuntime;
  if (name === "@amble/plugin/server/provider") return pluginProviderRuntime;
  if (name === "@amble/plugin/server/acp") return pluginAcpRuntime;
  if (name === "@amble/plugin/server/usage") return pluginUsageRuntime;
  if (name === "zod") return zod;
  if (name === "@amble/plugin/client/host")
    throw new Error(`${name} is private to the app host`);
  return nodeRequire(name);
}

export function evaluateBundle(bundle: string): PluginServerContribution {
  const evaluate: (source: string) => unknown = globalThis.eval;
  const factory = evaluate(bundle);
  if (typeof factory !== "function") throw new Error("Plugin server bundle is not executable");
  const exports = factory(runtimeRequire);
  const setup =
    exports !== null && typeof exports === "object" ? Reflect.get(exports, "default") : undefined;
  if (typeof setup !== "function") {
    throw new Error("Plugin server bundle must default export a function");
  }
  return setup as PluginServerContribution;
}
