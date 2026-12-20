# Amble identity for the desktop package.
#
# The Electron layout, tracing and Electron build steps live in Paseo's
# app/nix/desktop-package.nix. This wrapper changes only install paths, launcher
# and desktop-entry names so the same recipe produces an Amble bundle.
{
  pkgs,
  paseo,
  buildVersion,
}:
let
  upstream = pkgs.callPackage ../app/nix/desktop-package.nix {
    inherit paseo buildVersion;
  };
in
upstream.overrideAttrs (old: {
  pname = "amble-desktop";

  # The packaging hook reads helpers from the repository's scripts folder, which
  # sits beside app/, outside this derivation's source.
  preBuild = (old.preBuild or "") + ''
    mkdir -p ../scripts
    cp -r ${../scripts/lib} ../scripts/lib
  '';

  # The upstream installPhase names the bundle `Paseo.app` and the launcher
  # `paseo-desktop`. electron-builder now writes productName "Amble", so the
  # bundle and executable are Amble.app/Amble. Replace only install-time names;
  # `paseo://`, `paseo-desktop` package identifiers used by Electron and the
  # daemon remain untouched elsewhere.
  installPhase = builtins.replaceStrings
    [
      "Paseo.app"
      "MacOS/Paseo"
      "paseo-desktop"
    ]
    [
      "Amble.app"
      "MacOS/Amble"
      "amble-desktop"
    ]
    (old.installPhase or "");

  desktopItems = pkgs.lib.optionals pkgs.stdenv.hostPlatform.isLinux [
    (pkgs.makeDesktopItem {
      name = "amble-desktop";
      desktopName = "Amble";
      genericName = "AI Coding Agents";
      comment = "Run projects and AI agents on this computer";
      exec = "amble-desktop";
      icon = "amble-desktop";
      categories = [ "Development" ];
      startupWMClass = "amble-desktop";
    })
    # Hidden alias entry for Electron versions that publish the runtime app
    # name as the Wayland app_id instead of the app-root package name.
    (pkgs.makeDesktopItem {
      name = "Amble";
      desktopName = "Amble";
      genericName = "AI Coding Agents";
      comment = "Run projects and AI agents on this computer";
      exec = "amble-desktop";
      icon = "amble-desktop";
      categories = [ "Development" ];
      startupWMClass = "Amble";
      noDisplay = true;
    })
  ];

  postInstall = (old.postInstall or "") + ''
    ln -s amble-desktop $out/bin/paseo-desktop
  '';

  meta = (old.meta or { }) // {
    description = "Amble desktop app";
    homepage = "https://www.amblecode.com";
    mainProgram = "amble-desktop";
  };
})
