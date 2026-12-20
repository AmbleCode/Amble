{
  description = "Amble - run projects and AI agents on your own computer and reach them from a paired device";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs =
    {
      self,
      nixpkgs,
    }:
    let
      supportedSystems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems = nixpkgs.lib.genAttrs supportedSystems;
      pkgsFor = system: import nixpkgs { inherit system; };
    in
    {
      packages = forAllSystems (
        system:
        let
          pkgs = pkgsFor system;
          # The build recipe stays in one place: Paseo's app/nix/package.nix is a
          # Paseo-owned file and Amble only adds identity here. The dependency
          # hash is Amble-owned so this repository's hash-update workflow never
          # rewrites an upstream file.
          upstream = pkgs.callPackage ./app/nix/package.nix {
            npmDepsHash = pkgs.lib.fileContents ./nix/npm-deps.hash;
          };
          amble = pkgs.callPackage ./nix/package.nix { inherit upstream; };
          versionParts = pkgs.lib.splitString "." amble.version;
          sourceRevision = if self ? revCount && self.revCount != null then self.revCount else 0;
          buildRevision = sourceRevision - (sourceRevision / 10000) * 10000;
          desktopBuildVersion = pkgs.lib.concatStringsSep "." [
            (builtins.elemAt versionParts 0)
            (builtins.elemAt versionParts 1)
            (toString buildRevision)
          ];
          amble-desktop = pkgs.callPackage ./nix/desktop-package.nix {
            paseo = upstream;
            buildVersion = desktopBuildVersion;
          };
        in
        {
          default = amble;
          inherit amble amble-desktop;
          # Compatibility attributes for configurations that already follow the
          # Paseo flake. The packages are identical.
          paseo = amble;
          paseo-desktop = amble-desktop;
        }
      );

      checks = forAllSystems (
        system:
        let
          pkgs = pkgsFor system;
          packages = self.packages.${system};
        in
        {
          binaries =
            pkgs.runCommand "amble-binaries"
              {
                nativeBuildInputs = [ pkgs.findutils ];
              }
              ''
                test -x ${packages.amble}/bin/amble
                test -x ${packages.amble}/bin/paseo
                test -x ${packages.amble}/bin/paseo-server
                touch $out
              '';
        }
      );

      nixosModules.default =
        {
          config,
          pkgs,
          lib,
          ...
        }:
        {
          imports = [ ./app/nix/module.nix ];
          # Option and service names stay `services.paseo` (an identifier kept
          # through the rename). Everything a person reads says Amble.
          services.paseo.package =
            lib.mkDefault self.packages.${pkgs.stdenv.hostPlatform.system}.amble;
          config = lib.mkIf config.services.paseo.enable {
            systemd.services.paseo.description =
              lib.mkForce "Amble - run projects and AI agents on this computer";
          };
        };
      # Compatibility name for existing flake consumers.
      nixosModules.paseo = self.nixosModules.default;

      devShells = forAllSystems (
        system:
        let
          pkgs = pkgsFor system;
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.nodejs_22
              pkgs.python3
            ];
          };
        }
      );
    };
}
