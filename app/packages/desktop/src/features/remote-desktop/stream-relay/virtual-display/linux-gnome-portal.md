# GNOME and KDE portal virtual screen capture

The portal backend admits exact GNOME or KDE desktop tokens on Wayland as
candidates and uses one consented XDG RemoteDesktop + ScreenCast
portal session. `linux-gnome-portal.py` owns that session and passes only its
PipeWire FD/stream serial to the local media child and its EIS FD/`mapping_id`
to the local input child. Neither FD, portal path, nor token enters daemon
status or the network protocol. The media child selects the consented
`pipewire-serial`, emits bounded RGBA frames, and the existing hidden Electron
capture window turns them into a canvas video track on Amble's WebRTC pipeline.
The EIS child admits normalized pointer input only for the matching virtual
region. View-only sessions do not start an input binding. Closing a viewer
retires only its WebRTC session; explicit Remove, creator disconnect, or host
shutdown closes the children, their FDs, and the portal owner.

ScreenCast VIRTUAL cannot request a geometry, so this adapter offers only Automatic
mode through the beta.48 contract. It never promises one of the fixed modes
used by macOS and Windows. A desktop name alone proves no capability. The path requires
ScreenCast v6, virtual-source and mapping metadata, Python/Gio, the packaged
helpers, and usable PipeWire/libei runtimes. A consented screen is registered
only after its first bounded frame and EIS matching region are measured. A
stopped child cannot be replaced until exit is confirmed, and an unconfirmed
child also makes `probe` report unavailable so readiness never outruns cleanup.
KDE must pass these same capabilities and exact per-session identity checks;
there is no fallback to a global compositor input or reused PipeWire node ID.
Other compositors remain unavailable; physical Electron screens retain their
normal capture path. The portal may choose another geometry or deny consent, in
which case Create fails without advertising a virtual source or changing
display configuration. The actual bounded frame dimensions are shown with the
registered source after creation. Frames are bounded to 3840x2160, the same
ceiling the protocol allows for a fixed mode; a portal that asks for more fails
Create rather than degrading the stream.

Capability gate: this backend is not selected by default. GNOME Wayland hosts
report virtual display as unavailable until the host is explicitly qualified
through `gnomePortalQualified`, or `AMBLE_GNOMME_PORTAL_VIRTUAL_DISPLAY=1` is
set for a deliberate local trial. Compiled helpers, source tests and a passing
probe are not installation evidence, and a create request on a host that has
not passed the portal's own grant check fails closed rather than degrading to a
partly interactive session. The native factory's desktop-specific qualification
callback is owned separately; KDE defaults unqualified, and GNOME's legacy
qualification callback and trial flag do not qualify KDE. Source preparation
does not change either production gate or establish KDE installed support.

Close also owns an in-flight Create: it closes the pending frame source and
retires its child before returning. A late frame or status cannot register a
lease after Close. Concurrent failure and Close share one retirement deadline;
an unconfirmed exit retains the existing tombstone. Portal service replacement,
service disappearance, or bus closure cancels pending consent and closes the
exact session's children and descriptors. Signal subscriptions and bus handlers
are disposed with that owner.

Negotiation separates consent/bridge readiness (65 seconds) from first media
frame (15 seconds). The frame pipe is paused during consent to retain bounded
pipe backpressure; `PortalFrameSource` is created only after both bridge status
lines are valid. Close cancels status waiting as well as media waiting. Signal
exit or an observed child exit disables publication, input and pipeline readiness
without depending on immediate pipe EOF. Probe children are adopted before
reading status and remain owned through confirmed retirement; Close cancels and
awaits them, and prerequisite checks cannot launch a helper after Close. An
unconfirmed probe exit keeps a tombstone and never produces a ready answer.

The Linux package build compiles the two small C helpers against official
PipeWire and libei headers. Amble does not install those runtime libraries or
Python/Gio on the user's machine. Missing dependencies are setup prerequisites.
The helpers use no GStreamer stack or GPL component. See ADR-0034 before
changing dependencies, and [portal-helpers-NOTICE.md](portal-helpers-NOTICE.md)
for the helper runtime's license position and the review it still needs.

Automated tests cover portal request ordering, descriptor ownership, native
frame bounds/backpressure, EIS mapping and lifecycle, exact lease routing, the
renderer ACK sender boundary, the qualification gate, and the daemon's create
bound. WSL compiled the C children and ran their tests, but it has no GNOME
compositor or portal session. A physical GNOME acceptance run remains
unperformed. KDE acceptance is also unperformed: verify consent, decoded video identity, pointer and keyboard
targeting, view-only denial, measured mode, reconnect, and revoke/owner-
disconnect cleanup before claiming installed acceptance.

Primary contracts: [ScreenCast](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.ScreenCast.html),
[RemoteDesktop](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.RemoteDesktop.html),
[PipeWire](https://pipewire.pages.freedesktop.org/pipewire/page_man_pw_stream_connect_3.html),
and [libei](https://libinput.pages.freedesktop.org/libei/).
