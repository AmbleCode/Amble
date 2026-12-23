// Writes each listed plugin's assets/icon.png into the curated list as a data URI. The packaged
// daemon has no add-on sources to read, so run this after changing an icon or adding a plugin.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appRoot = path.resolve(packageRoot, "../..");
const curated = path.join(packageRoot, "src/features/plugin-inventory/curated-plugins");
const addons = JSON.parse(readFileSync(path.join(curated, "built-addons.json"), "utf8"));

const icons = {};
for (const { id, directory } of addons) {
  if (!directory) continue;
  const file = path.join(appRoot, directory, "assets/icon.png");
  if (existsSync(file))
    icons[id] = `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}
writeFileSync(path.join(curated, "built-addon-icons.json"), `${JSON.stringify(icons, null, 2)}\n`);
