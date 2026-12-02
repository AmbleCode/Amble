# Linux portal helper dependencies

`build-linux-portal.cjs` compiles `linux-portal-media.c` and
`linux-portal-eis.c` on the Linux packaging host against the development
packages that host provides. Amble vendors no PipeWire or libei source and ships
no copy of either library.

| Dependency | pkg-config name   | SPDX  | Upstream                                        | Authoritative text                                                                            |
| ---------- | ----------------- | ----- | ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| PipeWire   | `libpipewire-0.3` | `MIT` | <https://pipewire.pages.freedesktop.org/>       | `COPYING` in the upstream tree, installed by the distribution's `libpipewire-0.3-dev` package |
| libei      | `libei-1.0`       | `MIT` | <https://gitlab.freedesktop.org/libinput/libei> | `COPYING` in the upstream tree, installed by the distribution's `libei-dev` package           |

Both are permissive, so linking them into a separately executed helper raises no
copyleft obligation. The helpers are separate processes on purpose: the host
never loads PipeWire or libei itself, the portal owner's file descriptors stay
inside the consented session, and a helper crash cannot take the desktop down.
That isolation is a containment decision, not a licensing workaround.

The redistribution position for a packaged Linux build still needs the owner's
review before 0.1.4.1, together with ADR-0034. The open question is whether a
shipped package must carry the two license texts next to the helper binaries or
may rely on the distribution packages that provide the same libraries at run
time. Nothing in this directory decides that.
