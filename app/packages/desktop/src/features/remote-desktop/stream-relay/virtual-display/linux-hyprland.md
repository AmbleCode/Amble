# Linux virtual-screen adapter

Amble can create a **named Hyprland headless output** through a supervised,
Amble-authored helper. The helper receives only a generated `AMBLE-<uuid>` name and
one of three fixed 60 Hz modes. It invokes `hyprctl` with fixed arguments and no
shell, and removes only that name when Electron closes its stdin. Remove and
shutdown never target a physical output. A child killed without a chance to
run cleanup can still leave a headless output; installed failure testing must
qualify that limit before this backend is enabled.
If cleanup cannot be confirmed, the adapter refuses another Create and hides
newly observed capture IDs rather than treating a possibly orphaned output as
a physical screen. This conservative exclusion may also hide another newly
attached screen until the compositor confirms the named output is gone.

The adapter remains **unavailable in production** until Amble can prove that
Hyprland's named output maps to one exact capturable Electron screen source and
that source-specific input works. The existing Linux screen enumerator returns
no native screens, and Electron's PipeWire capturer returns one portal-selected
source rather than an enumerated source per monitor. The factory requires an
injected exact mapping and a qualified capture/input readiness probe; without
both it reports `capture-unavailable` and cannot create. A monitor appearing in
`hyprctl monitors` is not capture proof. Sway, GNOME, KWin, generic Wayland, and
X11 are not advertised by this adapter. `xrandr --newmode` is not used.

Hyprland documents named [headless output creation and removal](https://wiki.hypr.land/configuring/core/advanced-configuration/using-hyprctl/).
Electron documents [PipeWire's single-source capture limitation](https://www.electronjs.org/docs/latest/api/desktop-capturer/)
and the [display ID matching contract](https://www.electronjs.org/docs/latest/api/structures/desktop-capturer-source/).
No third-party source is copied into this implementation.
