const { execFileSync } = require("node:child_process");
const { copyFileSync, chmodSync, mkdirSync, statSync } = require("node:fs");
const path = require("node:path");

/** Compile only the MIT-licensed PipeWire/libei bridge used by GNOME portal capture. */ function buildLinuxPortal(
  arch,
) {
  if (process.platform !== "linux") {
    throw new Error("Linux portal helpers require a native Linux build host.");
  }
  if (arch !== process.arch || !["x64", "arm64"].includes(arch)) {
    throw new Error("Linux portal helpers require a matching native Linux build host.");
  }
  const root = path.resolve(__dirname, "..");
  const source = path.join(
    root,
    "src",
    "features",
    "remote-desktop",
    "stream-relay",
    "virtual-display",
  );
  const runtime = path.join(root, "toolchain", "native-portal", "runtime");
  mkdirSync(runtime, { recursive: true });
  const flags = (packageName) =>
    execFileSync("pkg-config", ["--cflags", "--libs", packageName], { encoding: "utf8" })
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  const compile = (name, packageName) => {
    const output = path.join(runtime, `amble-portal-${name}`);
    execFileSync(
      "cc",
      [
        "-O2",
        "-std=c11",
        "-Wall",
        "-Wextra",
        "-Werror",
        "-pthread",
        path.join(source, `linux-portal-${name}.c`),
        "-o",
        output,
        ...flags(packageName),
      ],
      { stdio: "inherit" },
    );
    if (!statSync(output).isFile() || statSync(output).size < 1024)
      throw new Error(`Linux portal ${name} helper was not built.`);
  };
  compile("media", "libpipewire-0.3");
  compile("eis", "libei-1.0");
  const script = path.join(runtime, "linux-gnome-portal.py");
  copyFileSync(path.join(source, "linux-gnome-portal.py"), script);
  chmodSync(script, 0o755);
  return runtime;
}

module.exports = { buildLinuxPortal };
if (require.main === module) buildLinuxPortal(process.arch);
