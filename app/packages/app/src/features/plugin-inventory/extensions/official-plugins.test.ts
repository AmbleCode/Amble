import { expect, test } from "vitest";
import { pluginDirectoryEntries } from "../plugin-directory/model";
import { isOfficialPlugin, OFFICIAL_PLUGIN_IDS, officialPluginSource } from "./official-plugins";

test("every official plugin is in the one Plugins list under the name it installs by", () => {
  for (const id of OFFICIAL_PLUGIN_IDS) {
    const entry = pluginDirectoryEntries.find((row) => row.id === officialPluginSource(id));
    expect(entry?.runtimeId).toBe(id);
    expect(isOfficialPlugin(id)).toBe(true);
  }
  expect(isOfficialPlugin("amble-teams")).toBe(false);
});
