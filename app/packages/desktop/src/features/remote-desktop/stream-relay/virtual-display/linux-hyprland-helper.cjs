// Amble-authored Hyprland output owner. This process receives no remote text.
// Its stdin is held open by Electron; an Electron crash closes the pipe.
const { spawnSync } = require("node:child_process");

const name = process.argv[2];
const width = Number(process.argv[3]);
const height = Number(process.argv[4]);
const refreshHz = Number(process.argv[5]);
if (
  !/^AMBLE-[a-f0-9]{32}$/.test(name || "") ||
  ![1280, 1920, 2560].includes(width) ||
  ![720, 1080, 1440].includes(height) ||
  !(
    (width === 1280 && height === 720) ||
    (width === 1920 && height === 1080) ||
    (width === 2560 && height === 1440)
  ) ||
  refreshHz !== 60
) {
  process.exit(2);
}

function hyprctl(args) {
  const result = spawnSync("hyprctl", args, {
    encoding: "utf8",
    shell: false,
    timeout: 4_000,
    maxBuffer: 16 * 1024,
    windowsHide: true,
  });
  return result.status === 0 && !result.error;
}

let created = false;
let closing = false;
function cleanup() {
  if (closing) return;
  closing = true;
  if (created) hyprctl(["output", "remove", name]);
  process.exit(0);
}

process.on("SIGTERM", cleanup);
process.on("SIGHUP", cleanup);
process.stdin.on("end", cleanup);
process.stdin.resume();

// A generated, previously absent name is the ownership token. Never disable,
// reconfigure, or remove an existing physical or user-created output.
if (!hyprctl(["output", "create", "headless", name])) process.exit(1);
created = true;
if (!hyprctl(["keyword", "monitor", `${name},${width}x${height}@${refreshHz},auto,1`])) {
  cleanup();
}
process.stdout.write("created\n");
