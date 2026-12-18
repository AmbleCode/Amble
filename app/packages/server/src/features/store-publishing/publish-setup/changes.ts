import { join } from "node:path";
import { saveAppIdentity, STORE_CREDENTIAL_FILE_NAMES } from "../store-submission/index.js";
import {
  ANDROID_LISTING_FIELDS,
  IOS_LISTING_FIELDS,
  PublishSetupError,
  type PublishSetupChange,
} from "./contracts.js";
import { hasProjectFile, projectFile, readProjectFile } from "./files.js";

export interface PlannedFile {
  /** Project-relative, forward slashes. */
  path: string;
  before: string | null;
  after: string;
}

type Change<K> = Extract<PublishSetupChange, { kind: K }>;

const quoted = (value: string) => `"${value}"`;
const array = (values: readonly string[]) => `([${values.map(quoted).join(", ")}])`;

/**
 * Set top-level Ruby directives in a fastlane settings file, keeping every other line. A directive
 * written any other way (indented in a block, computed) is custom code and is not rewritten.
 */
function setDirectives(
  source: string | null,
  directives: ReadonlyArray<{ name: string; value: string; list?: boolean }>,
): string {
  let text = source ?? "# Settings fastlane reads. Amble's assistant changes single lines here.\n";
  for (const { name, value, list } of directives) {
    const line = `${name}${list ? value : `(${value})`}`;
    const argument = list
      ? String.raw`\(\s*\[[^\][]*\]\s*\)`
      : String.raw`(?:\(\s*(?:"[^"\\#\n]*"|'[^'\\\n]*')\s*\)|[ \t]+(?:"[^"\\#\n]*"|'[^'\\\n]*'))`;
    const literal = new RegExp(`^${name}[ \\t]*${argument}[ \\t]*(?=#|\\r?$)`, "gm");
    const found = text.match(literal) ?? [];
    const mentions = text.match(new RegExp(`^[ \\t]*${name}\\b`, "gm")) ?? [];
    if (mentions.length !== found.length || found.length > 1)
      throw new PublishSetupError("PUBLISH_SETUP_CUSTOM");
    if (found.length === 1) text = text.replace(literal, () => line);
    else text = `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${line}\n`;
  }
  return text;
}

/** An existing fastlane config at the root wins; never create a second one that shadows it. */
async function configPath(root: string, name: string): Promise<string> {
  return (await readProjectFile(root, name)) === null ? `fastlane/${name}` : name;
}

async function planIdentity(root: string, change: Change<"app-identity">): Promise<PlannedFile> {
  const before = await readProjectFile(root, "app.json");
  let after: string | null = null;
  // The Publish wizard's own writer, with the write captured instead of performed.
  const saved = saveAppIdentity(
    {
      join,
      readTextFile: () => before,
      writeTextFile: (_path, content) => {
        after = content;
      },
    },
    { cwd: root, platform: change.platform, identifier: change.identifier },
  );
  if (saved.status !== "saved" || after === null)
    throw new PublishSetupError("PUBLISH_SETUP_INVALID", saved.message);
  return { path: "app.json", before, after };
}

async function planAppfile(root: string, change: Change<"appfile">): Promise<PlannedFile> {
  const directives: { name: string; value: string }[] = [];
  const add = (name: string, value: string | undefined) => {
    if (value !== undefined) directives.push({ name, value: quoted(value) });
  };
  add("app_identifier", change.bundleIdentifier);
  add("package_name", change.packageName);
  add("team_id", change.appleTeamId);
  add("itc_team_id", change.appStoreConnectTeamId);
  add("apple_id", change.appleId);
  if (change.useSavedPlayKey) {
    const name = STORE_CREDENTIAL_FILE_NAMES.android;
    let found: string | null = null;
    // Existence only: the key is never opened.
    for (const directory of [".amble", ".lyre"]) {
      const candidate = `${directory}/store/${name}`;
      if (await hasProjectFile(root, candidate)) {
        found = candidate;
        break;
      }
    }
    if (!found)
      throw new PublishSetupError(
        "PUBLISH_SETUP_INVALID",
        "No Play key is saved for this project yet. The person adds it in Publish first.",
      );
    add("json_key_file", found);
  }
  if (!directives.length)
    throw new PublishSetupError("PUBLISH_SETUP_INVALID", "Name at least one value to set.");
  const path = await configPath(root, "Appfile");
  const before = await readProjectFile(root, path);
  return { path, before, after: setDirectives(before, directives) };
}

async function planScreenshots(root: string, change: Change<"screenshots">): Promise<PlannedFile> {
  const ios = change.platform === "ios";
  if (ios ? change.appPackageName : change.devices || change.scheme)
    throw new PublishSetupError(
      "PUBLISH_SETUP_INVALID",
      "devices and scheme are iOS settings; appPackageName is an Android setting.",
    );
  const directives: { name: string; value: string; list?: boolean }[] = [];
  if (change.devices)
    directives.push({ name: "devices", value: array(change.devices), list: true });
  if (change.locales)
    directives.push({
      name: ios ? "languages" : "locales",
      value: array(change.locales),
      list: true,
    });
  if (change.scheme) directives.push({ name: "scheme", value: quoted(change.scheme) });
  if (change.appPackageName)
    directives.push({ name: "app_package_name", value: quoted(change.appPackageName) });
  if (!directives.length)
    throw new PublishSetupError("PUBLISH_SETUP_INVALID", "Name at least one value to set.");
  const path = await configPath(root, ios ? "Snapfile" : "Screengrabfile");
  const before = await readProjectFile(root, path);
  return { path, before, after: setDirectives(before, directives) };
}

/** The fastlane metadata file `deliver` and `supply` read for one listing field. */
export function listingPath(platform: "ios" | "android", locale: string, field: string): string {
  const fields: readonly string[] =
    platform === "ios" ? IOS_LISTING_FIELDS : ANDROID_LISTING_FIELDS;
  if (!fields.includes(field))
    throw new PublishSetupError(
      "PUBLISH_SETUP_INVALID",
      `${platform} listings use: ${fields.join(", ")}.`,
    );
  if (platform === "ios") return `fastlane/metadata/${locale}/${field}.txt`;
  const file = field === "changelog" ? "changelogs/default" : field;
  return `fastlane/metadata/android/${locale}/${file}.txt`;
}

async function planListing(root: string, change: Change<"listing-text">): Promise<PlannedFile> {
  const path = listingPath(change.platform, change.locale, change.field);
  const before = await readProjectFile(root, path);
  return { path, before, after: `${change.text.replace(/\s+$/, "")}\n` };
}

/** What a change would write. Reads only; nothing is created here. */
export async function planPublishSetupChange(
  root: string,
  change: PublishSetupChange,
): Promise<PlannedFile> {
  let planned: PlannedFile;
  switch (change.kind) {
    case "app-identity":
      planned = await planIdentity(root, change);
      break;
    case "appfile":
      planned = await planAppfile(root, change);
      break;
    case "screenshots":
      planned = await planScreenshots(root, change);
      break;
    case "listing-text":
      planned = await planListing(root, change);
      break;
  }
  await projectFile(root, planned.path);
  if (planned.before === planned.after) throw new PublishSetupError("PUBLISH_SETUP_UNCHANGED");
  return planned;
}
