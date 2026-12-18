import path from "node:path";

/** Lyre-authored staged desktop discovery; never falls back to another product. */
export function desktopAppCandidates(input: {
  platform: string;
  home: string;
  localAppData?: string;
  arch: string;
}): string[] {
  const name = "Lyre Foundation";
  if (input.platform === "darwin") {
    // Amble.app from 0.2.7 (and a Homebrew install of any version); an install updated in
    // place, or dragged from an earlier disk image, is still Lyre Foundation.app.
    return [
      "/Applications/Amble.app",
      path.posix.join(input.home, "Applications", "Amble.app"),
      `/Applications/${name}.app`,
      path.posix.join(input.home, "Applications", `${name}.app`),
    ];
  }
  if (input.platform === "linux") {
    // ADR-0092: the launcher is `lyre`. The install folder follows productName, so packages
    // built after the Amble rename use /opt/Amble; earlier ones keep /opt/Lyre and the older
    // names (accepted until at least 2027-10-27).
    return [
      "/usr/bin/lyre",
      "/opt/Amble/lyre",
      "/opt/Lyre/lyre",
      `/usr/bin/${name}`,
      `/opt/${name}/${name}`,
      path.posix.join(input.home, "Applications", `Lyre-Foundation-${input.arch}.AppImage`),
    ];
  }
  if (input.platform === "win32" && input.localAppData) {
    // Fresh installs use Programs\Amble\Amble.exe. An upgraded install keeps its folder
    // (Lyre or Lyre Foundation) and now holds Amble.exe; one that has not been upgraded yet
    // still holds Lyre.exe (ADR-0092) or, before that, Lyre Foundation.exe.
    const programs = path.win32.join(input.localAppData, "Programs");
    return [
      path.win32.join(programs, "Amble", "Amble.exe"),
      path.win32.join(programs, "Lyre", "Amble.exe"),
      path.win32.join(programs, name, "Amble.exe"),
      path.win32.join(programs, "Lyre", "Lyre.exe"),
      path.win32.join(programs, name, "Lyre.exe"),
      path.win32.join(programs, name, `${name}.exe`),
    ];
  }
  return [];
}
