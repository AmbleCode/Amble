#!/usr/bin/env python3
"""Own one consented, capability-checked Wayland portal virtual-display session.

PipeWire and EIS descriptors stay in this local owner and its fixed children.
The parent registers a source only after measured media and matching input.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import gi

gi.require_version("Gio", "2.0")
from gi.repository import Gio, GLib


PORTAL = "org.freedesktop.portal.Desktop"
OBJECT = "/org/freedesktop/portal/desktop"
SCREENCAST = "org.freedesktop.portal.ScreenCast"
REMOTE_DESKTOP = "org.freedesktop.portal.RemoteDesktop"
REQUEST = "org.freedesktop.portal.Request"
SESSION = "org.freedesktop.portal.Session"
CALL_TIMEOUT_MS = 10_000
CONSENT_TIMEOUT_MS = 60_000


def value(item: Any) -> Any:
    """Unwrap nested GVariants without interpreting opaque portal tokens."""
    while isinstance(item, GLib.Variant):
        item = item.unpack()
    if isinstance(item, dict):
        return {key: value(entry) for key, entry in item.items()}
    if isinstance(item, (list, tuple)):
        return type(item)(value(entry) for entry in item)
    return item


@dataclass(frozen=True)
class StreamIdentity:
    node_id: int
    pipewire_serial: int
    mapping_id: str


SOURCE_MONITOR = 1
SOURCE_VIRTUAL = 4


def parse_virtual_stream(result: dict[str, Any]) -> StreamIdentity:
    """Require one session-scoped virtual stream and a stable input mapping."""
    return parse_stream(result, SOURCE_VIRTUAL)


def parse_stream(result: dict[str, Any], source_type: int) -> StreamIdentity:
    """Require exactly one consented stream of `source_type` and an input mapping.

    Zero, several or wrong-type streams are refused; a monitor is never guessed.
    """
    streams = value(result.get("streams"))
    if not isinstance(streams, (tuple, list)) or len(streams) != 1:
        raise RuntimeError("PORTAL_STREAM_COUNT_INVALID")
    stream = streams[0]
    if not isinstance(stream, (tuple, list)) or len(stream) != 2:
        raise RuntimeError("PORTAL_STREAM_INVALID")
    node, props = stream
    if not isinstance(node, int) or not isinstance(props, dict):
        raise RuntimeError("PORTAL_STREAM_INVALID")
    if props.get("source_type") != source_type:
        raise RuntimeError(
            "PORTAL_SOURCE_NOT_MONITOR" if source_type == SOURCE_MONITOR
            else "PORTAL_SOURCE_NOT_VIRTUAL"
        )
    serial = props.get("pipewire-serial")
    mapping = props.get("mapping_id")
    if not isinstance(serial, int) or serial < 1:
        raise RuntimeError("PORTAL_STREAM_SERIAL_MISSING")
    if not isinstance(mapping, str) or not mapping or len(mapping) > 256:
        raise RuntimeError("PORTAL_INPUT_MAPPING_MISSING")
    return StreamIdentity(node, serial, mapping)


class PortalSession:
    def __init__(self, bus: Gio.DBusConnection, source_type: int = SOURCE_VIRTUAL):
        if source_type not in (SOURCE_MONITOR, SOURCE_VIRTUAL):
            raise ValueError("source_type")
        self.bus = bus
        self.source_type = source_type
        self.session_path: str | None = None
        self.pipewire_fd: int | None = None
        self.eis_fd: int | None = None
        self.stream: StreamIdentity | None = None
        self.closed = False
        self._closed_signal: int | None = None
        self._service_signal: int | None = None
        self._bus_closed_handler: int | None = None
        self._request_loop: GLib.MainLoop | None = None
        self._request_path: str | None = None
        self.media_child: subprocess.Popen[bytes] | None = None
        self.input_child: subprocess.Popen[bytes] | None = None

    def _watch_service(self) -> None:
        self._service_signal = self.bus.signal_subscribe(
            "org.freedesktop.DBus", "org.freedesktop.DBus", "NameOwnerChanged",
            "/org/freedesktop/DBus", PORTAL, Gio.DBusSignalFlags.NONE,
            self._on_service_changed, None,
        )
        self._bus_closed_handler = self.bus.connect("closed", self._on_bus_closed)
        if self.bus.is_closed():
            self.close()
            raise RuntimeError("PORTAL_SESSION_CLOSED")

    def _on_service_changed(self, _bus: Any, _sender: str, _path: str,
                            _interface: str, _signal: str, payload: Any,
                            _user: Any) -> None:
        name, previous, current = value(payload)
        if name == PORTAL and previous and previous != current:
            self.close()

    def _on_bus_closed(self, *_args: Any) -> None:
        self.close()

    def launch_bridges(self) -> None:
        """Give only this consented session's FDs to fixed local children.

        fd 3 carries bounded raw frames to the parent; fd 4 carries validated
        control input to EIS, and fd 5 reports the fixed EIS readiness line.
        None of those FDs or portal identifiers enter daemon status/logs.
        """
        if not self.stream or self.pipewire_fd is None or self.eis_fd is None:
            raise RuntimeError("PORTAL_SESSION_MISSING")
        directory = Path(__file__).resolve().parent
        media = directory / "amble-portal-media"
        input_helper = directory / "amble-portal-eis"
        if not all(os.access(path, os.X_OK) for path in (media, input_helper)):
            raise RuntimeError("PORTAL_BRIDGE_MISSING")
        for fd in (3, 4, 5):
            try:
                os.fstat(fd)
            except OSError as error:
                raise RuntimeError("PORTAL_BRIDGE_PIPE_MISSING") from error
        try:
            self.media_child = subprocess.Popen(
                [str(media), str(self.pipewire_fd), str(self.stream.pipewire_serial)],
                stdin=subprocess.DEVNULL, stdout=3, stderr=subprocess.DEVNULL,
                pass_fds=(self.pipewire_fd,), close_fds=True,
            )
            self.input_child = subprocess.Popen(
                [str(input_helper), str(self.eis_fd), self.stream.mapping_id],
                stdin=4, stdout=5, stderr=subprocess.DEVNULL,
                pass_fds=(self.eis_fd,), close_fds=True,
            )
        except OSError as error:
            self._stop_children()
            raise RuntimeError("PORTAL_BRIDGE_FAILED") from error

    def _stop_children(self) -> None:
        unresolved: list[subprocess.Popen[bytes]] = []
        for child in (self.input_child, self.media_child):
            if child is None:
                continue
            try:
                if child.poll() is None:
                    child.terminate()
                    try:
                        child.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        child.kill()
                        child.wait(timeout=2)
            except (OSError, subprocess.TimeoutExpired):
                # Keep the process handle as a tombstone until this owner exits.
                # Both C children also use PR_SET_PDEATHSIG(SIGKILL).
                unresolved.append(child)
        if self.input_child not in unresolved:
            self.input_child = None
        if self.media_child not in unresolved:
            self.media_child = None

    def bridges_alive(self) -> bool:
        return bool(
            self.media_child and self.media_child.poll() is None and
            self.input_child and self.input_child.poll() is None
        )

    def _call(self, path: str, interface: str, method: str, args: GLib.Variant) -> Any:
        reply = self.bus.call_sync(
            PORTAL, path, interface, method, args, None,
            Gio.DBusCallFlags.NONE, CALL_TIMEOUT_MS, None,
        )
        return value(reply)

    def _property(self, interface: str, name: str) -> int:
        result = self._call(
            OBJECT, "org.freedesktop.DBus.Properties", "Get",
            GLib.Variant("(ss)", (interface, name)),
        )
        found = value(result[0])
        if not isinstance(found, int):
            raise RuntimeError("PORTAL_CAPABILITY_INVALID")
        return found

    def probe(self) -> None:
        if not (self._property(SCREENCAST, "AvailableSourceTypes") & self.source_type):
            raise RuntimeError(
                "PORTAL_MONITOR_UNAVAILABLE" if self.source_type == SOURCE_MONITOR
                else "PORTAL_VIRTUAL_UNAVAILABLE"
            )
        # This owner requires pipewire-serial to avoid reused node IDs.
        if self._property(SCREENCAST, "version") < 6:
            raise RuntimeError("PORTAL_STREAM_SERIAL_UNAVAILABLE")
        if self._property(REMOTE_DESKTOP, "version") < 2:
            raise RuntimeError("PORTAL_EIS_UNAVAILABLE")
        if self._property(REMOTE_DESKTOP, "AvailableDeviceTypes") & 3 != 3:
            raise RuntimeError("PORTAL_INPUT_UNAVAILABLE")

    def _request(
        self, interface: str, method: str, signature: str, arguments: tuple[Any, ...],
    ) -> dict[str, Any]:
        token = "amble_" + uuid.uuid4().hex
        options = dict(arguments[-1])
        options["handle_token"] = GLib.Variant("s", token)
        arguments = (*arguments[:-1], options)
        # Subscribe *before* the method call: a fast portal response must not
        # race registration. D-Bus callbacks dispatch on this thread's context.
        matched: dict[str, Any] = {}
        expected_path: str | None = None
        early: list[tuple[str, Any]] = []
        loop = GLib.MainLoop()

        def on_response(
            _bus: Gio.DBusConnection, _sender: str, path: str,
            _interface: str, _signal: str, payload: GLib.Variant, _user: Any,
        ) -> None:
            if expected_path is None:
                # Only the unpredictable sender component is unknown yet;
                # unrelated portal requests must not evict this one.
                if path.endswith("/" + token) and len(early) < 1:
                    early.append((path, value(payload)))
                return
            if expected_path != path:
                return
            code, result = value(payload)
            matched["code"] = code
            matched["result"] = result
            if loop.is_running():
                loop.quit()

        subscription = self.bus.signal_subscribe(
            PORTAL, REQUEST, "Response", None, None,
            Gio.DBusSignalFlags.NONE, on_response, None,
        )
        timer: int | None = None
        try:
            (expected_path,) = self._call(
                OBJECT, interface, method, GLib.Variant(signature, arguments),
            )
            if not isinstance(expected_path, str) or not re.fullmatch(
                r"/org/freedesktop/portal/desktop/request/[A-Za-z0-9_]+/[A-Za-z0-9_]+",
                expected_path,
            ):
                raise RuntimeError("PORTAL_REQUEST_INVALID")
            self._request_path = expected_path
            self._request_loop = loop
            for path, response in early:
                if path == expected_path:
                    matched["code"], matched["result"] = response
                    break

            def on_timeout() -> bool:
                matched["timeout"] = True
                loop.quit()
                return GLib.SOURCE_REMOVE

            timer = GLib.timeout_add(CONSENT_TIMEOUT_MS, on_timeout)
            if "code" not in matched:
                loop.run()
            if self.closed:
                raise RuntimeError("PORTAL_SESSION_CLOSED")
            if matched.get("timeout"):
                self._call(expected_path, REQUEST, "Close", GLib.Variant("()", ()))
                raise RuntimeError("PORTAL_CONSENT_TIMEOUT")
            if matched.get("code") != 0:
                raise RuntimeError("PORTAL_CONSENT_DENIED")
            result = matched.get("result")
            if not isinstance(result, dict):
                raise RuntimeError("PORTAL_RESPONSE_INVALID")
            return result
        finally:
            self._request_path = None
            self._request_loop = None
            if timer is not None and not matched.get("timeout"):
                GLib.source_remove(timer)
            self.bus.signal_unsubscribe(subscription)

    def _take_fd(self, interface: str, method: str) -> int:
        if not self.session_path:
            raise RuntimeError("PORTAL_SESSION_MISSING")
        reply, fd_list = self.bus.call_with_unix_fd_list_sync(
            PORTAL, OBJECT, interface, method,
            GLib.Variant("(oa{sv})", (self.session_path, {})), None,
            Gio.DBusCallFlags.NONE, CALL_TIMEOUT_MS, None, None,
        )
        (handle,) = value(reply)
        if not isinstance(handle, int) or fd_list is None:
            raise RuntimeError("PORTAL_FD_MISSING")
        fd = fd_list.get(handle)
        if fd < 0:
            raise RuntimeError("PORTAL_FD_MISSING")
        return fd

    def start(self) -> StreamIdentity:
        try:
            self._watch_service()
            self.probe()
            created = self._request(
                REMOTE_DESKTOP, "CreateSession", "(a{sv})",
                ({"session_handle_token": GLib.Variant("s", "amble_" + uuid.uuid4().hex)},),
            )
            path = created.get("session_handle")
            if not isinstance(path, str) or not path.startswith(
                "/org/freedesktop/portal/desktop/session/"
            ):
                raise RuntimeError("PORTAL_SESSION_INVALID")
            self.session_path = path
            self._closed_signal = self.bus.signal_subscribe(
                PORTAL, SESSION, "Closed", path, None,
                Gio.DBusSignalFlags.NONE, self._on_closed, None,
            )
            self._request(
                REMOTE_DESKTOP, "SelectDevices", "(oa{sv})",
                (path, {"types": GLib.Variant("u", 3)}),
            )
            self._request(
                SCREENCAST, "SelectSources", "(oa{sv})",
                (path, {"types": GLib.Variant("u", self.source_type),
                        "multiple": GLib.Variant("b", False)}),
            )
            started = self._request(
                REMOTE_DESKTOP, "Start", "(osa{sv})", (path, "", {}),
            )
            if started.get("devices", 0) & 3 != 3:
                raise RuntimeError("PORTAL_INPUT_DENIED")
            self.stream = parse_stream(started, self.source_type)
            self.pipewire_fd = self._take_fd(SCREENCAST, "OpenPipeWireRemote")
            self.eis_fd = self._take_fd(REMOTE_DESKTOP, "ConnectToEIS")
            return self.stream
        except Exception:
            self.close()
            raise

    def _on_closed(self, *_args: Any) -> None:
        self.close()

    def close(self) -> None:
        if self.closed:
            return
        self.closed = True
        self._stop_children()
        if self._request_path:
            try:
                self._call(self._request_path, REQUEST, "Close", GLib.Variant("()", ()))
            except GLib.Error:
                pass
        if self._request_loop and self._request_loop.is_running():
            self._request_loop.quit()
        for fd in (self.eis_fd, self.pipewire_fd):
            if fd is not None:
                try:
                    os.close(fd)
                except OSError:
                    # One already-closed descriptor cannot strand the other
                    # descriptor or the compositor-owned session.
                    pass
        self.eis_fd = None
        self.pipewire_fd = None
        if self._closed_signal is not None:
            self.bus.signal_unsubscribe(self._closed_signal)
            self._closed_signal = None
        if self._service_signal is not None:
            self.bus.signal_unsubscribe(self._service_signal)
            self._service_signal = None
        if self._bus_closed_handler is not None:
            self.bus.disconnect(self._bus_closed_handler)
            self._bus_closed_handler = None
        if self.session_path:
            try:
                self._call(self.session_path, SESSION, "Close", GLib.Variant("()", ()))
            except GLib.Error:
                pass  # Already closed by the portal or compositor.
            self.session_path = None


def main() -> int:
    # Optional second argument selects a consented physical monitor; the default
    # stays the virtual source so existing callers are unchanged.
    if (
        len(sys.argv) not in (2, 3)
        or sys.argv[1] not in ("probe", "hold", "run")
        or (len(sys.argv) == 3 and sys.argv[2] != "monitor")
    ):
        return 2
    source_type = SOURCE_MONITOR if len(sys.argv) == 3 else SOURCE_VIRTUAL
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        session = PortalSession(bus, source_type)
        if sys.argv[1] == "probe":
            session.probe()
            print("portal-prerequisites-present", flush=True)
            return 0
        def on_stdin(_source: Any, condition: GLib.IOCondition) -> bool:
            if condition & (GLib.IOCondition.HUP | GLib.IOCondition.ERR):
                session.close()
                return GLib.SOURCE_REMOVE
            if not os.read(0, 1):
                session.close()
                return GLib.SOURCE_REMOVE
            return True

        GLib.io_add_watch(0, GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR, on_stdin)
        session.start()
        if sys.argv[1] == "run":
            session.launch_bridges()
            print("portal-bridges-started", flush=True)

            def check_bridges() -> bool:
                if session.closed:
                    return GLib.SOURCE_REMOVE
                if not session.bridges_alive():
                    session.close()
                    return GLib.SOURCE_REMOVE
                return True

            GLib.timeout_add(250, check_bridges)
        # This describes portal authorization only. It is not a Amble media
        # or input readiness signal and must never be wired to product status.
        if sys.argv[1] == "hold":
            print("portal-session-owned", flush=True)
        context = GLib.MainContext.default()

        while not session.closed:
            context.iteration(True)
        return 0
    except (GLib.Error, RuntimeError, OSError) as error:
        # Fixed error codes only; never echo portal tokens, stream metadata or
        # local D-Bus diagnostics to the untrusted parent log.
        code = str(error) if isinstance(error, RuntimeError) else "PORTAL_UNAVAILABLE"
        if not re.fullmatch(r"PORTAL_[A-Z_]+", code):
            code = "PORTAL_UNAVAILABLE"
        print(code, file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
