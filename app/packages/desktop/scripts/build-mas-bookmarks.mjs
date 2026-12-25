import { existsSync, mkdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

if (process.platform !== "darwin") throw new Error("MAC_APP_STORE_BUILD_REQUIRES_MACOS");
const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const externalRoot = realpathSync("/Volumes/New Volume/AmbleBuilds");
if (
  externalRoot !== "/Volumes/New Volume/AmbleBuilds" ||
  !realpathSync(desktop).startsWith(`${externalRoot}/`)
)
  throw new Error("MAC_APP_STORE_BUILD_REQUIRES_EXTERNAL_WORKSPACE");
const headers = process.env.AMBLE_MAS_NODE_HEADERS;
if (!headers || !existsSync(path.join(headers, "node_api.h")))
  throw new Error(
    "MAC_APP_STORE_NODE_HEADERS_REQUIRED: set AMBLE_MAS_NODE_HEADERS to prepared Node/Electron N-API headers.",
  );
const arch = process.argv[2] ?? process.arch;
if (arch !== "arm64" && arch !== "x64") throw new Error("MAC_APP_STORE_ARCH_INVALID");
const output = path.join(desktop, "dist/mas-host");
mkdirSync(output, { recursive: true });
const result = spawnSync(
  "xcrun",
  [
    "clang++",
    "-std=c++17",
    "-shared",
    "-fPIC",
    "-fobjc-arc",
    "-framework",
    "Foundation",
    "-undefined",
    "dynamic_lookup",
    "-DNODE_GYP_MODULE_NAME=amble_bookmarks",
    "-mmacosx-version-min=13.0",
    "-arch",
    arch === "x64" ? "x86_64" : "arm64",
    "-I",
    headers,
    path.join(desktop, "src/features/host-presence/mac-app-store/native/bookmarks.mm"),
    "-o",
    path.join(output, "amble-bookmarks.node"),
  ],
  { stdio: "inherit", shell: false },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
