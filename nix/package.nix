# Amble identity for the daemon and CLI package.
#
# The build recipe (source filtering, npm dependencies, tracing, wrappers) lives
# in Paseo's app/nix/package.nix. This file only changes what people read and
# adds the `amble` launcher next to the retained `paseo` identifier.
{
  upstream,
}:
upstream.overrideAttrs (old: {
  pname = "amble";

  postInstall = (old.postInstall or "") + ''
    ln -s paseo $out/bin/amble
  '';

  meta = (old.meta or { }) // {
    description = "Amble daemon and CLI for running projects and AI agents on your own computer";
    homepage = "https://www.amblecode.com";
    mainProgram = "amble";
  };
})
