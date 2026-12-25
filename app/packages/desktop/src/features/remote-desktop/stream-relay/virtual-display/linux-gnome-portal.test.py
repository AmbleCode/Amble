"""Small no-compositor tests for the GNOME portal session owner."""

from __future__ import annotations

import importlib.util
import os
import unittest
from pathlib import Path
from unittest.mock import ANY, Mock, patch

from gi.repository import Gio, GLib


SOURCE = Path(__file__).with_name("linux-gnome-portal.py")
SPEC = importlib.util.spec_from_file_location("amble_gnome_portal", SOURCE)
assert SPEC and SPEC.loader
portal = importlib.util.module_from_spec(SPEC)
import sys
sys.modules[SPEC.name] = portal
SPEC.loader.exec_module(portal)


def virtual_stream() -> dict:
    return {
        "devices": 3,
        "streams": [(7, {
            "source_type": 4,
            "pipewire-serial": 101,
            "mapping_id": "portal-region-1",
        })],
    }


class FakeBus:
    def __init__(self):
        self.callback = None
        self.expected = ""
        self.subscribed_before_call = False
        self.cancel_on_call = None
        self.closed_request = False
        self.response_synchronous = False
        self.extra_unmatched_response = False
        self.service_callback = None
        self.bus_callback = None
        self.unsubscribed = []
        self.disconnected = []

    def connect(self, signal, callback):
        assert signal == "closed"
        self.bus_callback = callback
        return 3

    def disconnect(self, handler):
        self.disconnected.append(handler)
        self.bus_callback = None

    def is_closed(self):
        return False

    def signal_subscribe(self, _sender, interface, _signal, _path, _arg,
                         _flags, callback, _data):
        if interface == portal.REQUEST:
            self.callback = callback
        if interface == "org.freedesktop.DBus":
            self.service_callback = callback
            return 2
        return 1

    def signal_unsubscribe(self, _subscription):
        self.unsubscribed.append(_subscription)
        if _subscription == 2:
            self.service_callback = None
        else:
            self.callback = None

    def call_sync(self, _sender, path, interface, method, _args,
                  _reply, _flags, _timeout, _cancel):
        if interface == portal.REMOTE_DESKTOP and method == "CreateSession":
            self.subscribed_before_call = self.callback is not None
            token = portal.value(_args)[0]["handle_token"]
            self.expected = "/org/freedesktop/portal/desktop/request/1_1/" + token
            if self.cancel_on_call:
                GLib.idle_add(self.cancel_on_call)
                return GLib.Variant("(o)", (self.expected,))
            callback = self.callback

            def reply():
                if self.extra_unmatched_response:
                    for index in range(4):
                        callback(self, PORTAL, self.expected + f"_other{index}",
                                 portal.REQUEST, "Response",
                                 GLib.Variant("(ua{sv})", (0, {})), None)
                callback(self, PORTAL, self.expected, portal.REQUEST, "Response",
                         GLib.Variant("(ua{sv})", (0, {
                             "session_handle": GLib.Variant(
                                 "s", "/org/freedesktop/portal/desktop/session/1_1/s1"),
                         })), None)
                return GLib.SOURCE_REMOVE

            if self.response_synchronous:
                reply()
            else:
                GLib.idle_add(reply)
            return GLib.Variant("(o)", (self.expected,))
        if interface == portal.REQUEST and method == "Close":
            self.closed_request = True
            return GLib.Variant("()", ())
        if interface == portal.SESSION and method == "Close":
            return GLib.Variant("()", ())
        raise AssertionError((path, interface, method))


PORTAL = portal.PORTAL


class PortalSessionTests(unittest.TestCase):
    def test_service_and_bus_loss_cancel_pending_consent_and_dispose_watchers(self):
        for loss in ("service", "bus"):
            with self.subTest(loss=loss):
                bus = FakeBus()
                session = portal.PortalSession(bus)
                session._watch_service()

                def disappear():
                    if loss == "service":
                        bus.service_callback(bus, "org.freedesktop.DBus", "",
                                             "org.freedesktop.DBus", "NameOwnerChanged",
                                             GLib.Variant("(sss)", (PORTAL, ":1.4", "")), None)
                    else:
                        bus.bus_callback(bus, False, None)
                    return GLib.SOURCE_REMOVE

                bus.cancel_on_call = disappear
                with self.assertRaisesRegex(RuntimeError, "PORTAL_SESSION_CLOSED"):
                    session._request(portal.REMOTE_DESKTOP, "CreateSession", "(a{sv})", ({},))
                self.assertTrue(bus.closed_request)
                self.assertIn(2, bus.unsubscribed)
                self.assertEqual(bus.disconnected, [3])
                self.assertIsNone(bus.callback)
                self.assertIsNone(bus.service_callback)
                session.close()
                self.assertEqual(bus.disconnected, [3])

    def test_service_replacement_retires_exact_children_fds_and_session(self):
        bus = Mock()
        bus.is_closed.return_value = False
        bus.signal_subscribe.return_value = 12
        bus.connect.return_value = 13
        session = portal.PortalSession(bus)
        session._watch_service()
        session.session_path = "/org/freedesktop/portal/desktop/session/1_1/s1"
        session._closed_signal = 14
        session._call = Mock()
        media, input_helper = Mock(), Mock()
        media.poll.return_value = input_helper.poll.return_value = None
        session.media_child, session.input_child = media, input_helper
        first, first_writer = os.pipe()
        second, second_writer = os.pipe()
        session.pipewire_fd, session.eis_fd = first, second
        try:
            session._on_service_changed(bus, "", "", "", "",
                                       GLib.Variant("(sss)", (PORTAL, ":1.4", ":1.5")), None)
            media.terminate.assert_called_once()
            input_helper.terminate.assert_called_once()
            for fd in (first, second):
                with self.assertRaises(OSError):
                    os.fstat(fd)
            session._call.assert_called_once_with(
                "/org/freedesktop/portal/desktop/session/1_1/s1", portal.SESSION,
                "Close", ANY,
            )
            self.assertEqual([call.args[0] for call in bus.signal_unsubscribe.call_args_list], [14, 12])
            bus.disconnect.assert_called_once_with(13)
            session.close()
            media.terminate.assert_called_once()
        finally:
            os.close(first_writer)
            os.close(second_writer)

    def test_unrelated_service_change_does_not_close_session(self):
        session = portal.PortalSession(Mock())
        for names in (("other.service", ":1.4", ""), (PORTAL, "", ":1.4"),
                      (PORTAL, ":1.4", ":1.4")):
            session._on_service_changed(None, "", "", "", "",
                                       GLib.Variant("(sss)", names), None)
            self.assertFalse(session.closed)

    def test_closed_bus_retires_active_bridges_and_both_descriptors(self):
        bus = Mock()
        bus.is_closed.return_value = False
        bus.signal_subscribe.return_value = 22
        bus.connect.return_value = 23
        session = portal.PortalSession(bus)
        session._watch_service()
        session.session_path = "/org/freedesktop/portal/desktop/session/1_1/s2"
        session._call = Mock(side_effect=GLib.Error("closed bus"))
        media, input_helper = Mock(), Mock()
        media.poll.return_value = input_helper.poll.return_value = None
        session.media_child, session.input_child = media, input_helper
        first, first_writer = os.pipe()
        second, second_writer = os.pipe()
        session.pipewire_fd, session.eis_fd = first, second
        try:
            session._on_bus_closed(bus, False, None)
            self.assertTrue(session.closed)
            media.terminate.assert_called_once()
            input_helper.terminate.assert_called_once()
            for fd in (first, second):
                with self.assertRaises(OSError):
                    os.fstat(fd)
            self.assertIsNone(session.session_path)
            bus.signal_unsubscribe.assert_called_once_with(22)
            bus.disconnect.assert_called_once_with(23)
        finally:
            os.close(first_writer)
            os.close(second_writer)

    def test_already_closed_bus_disposes_watchers_before_consent(self):
        bus = Mock()
        bus.is_closed.return_value = True
        bus.signal_subscribe.return_value = 32
        bus.connect.return_value = 33
        session = portal.PortalSession(bus)
        session.probe = Mock()
        session._request = Mock()
        with self.assertRaisesRegex(RuntimeError, "PORTAL_SESSION_CLOSED"):
            session.start()
        session.probe.assert_not_called()
        session._request.assert_not_called()
        bus.signal_unsubscribe.assert_called_once_with(32)
        bus.disconnect.assert_called_once_with(33)

    def test_bridge_launch_passes_only_consent_fds_and_closes_both_children(self):
        session = portal.PortalSession(Mock())
        session.stream = portal.StreamIdentity(7, 101, "portal-region-1")
        session.pipewire_fd = 71
        session.eis_fd = 72
        media = Mock()
        media.poll.return_value = None
        input_helper = Mock()
        input_helper.poll.return_value = None
        with patch.object(portal.os, "access", return_value=True), \
             patch.object(portal.os, "fstat"), \
             patch.object(portal.subprocess, "Popen", side_effect=[media, input_helper]) as launch:
            session.launch_bridges()
        self.assertEqual(launch.call_count, 2)
        self.assertEqual(launch.call_args_list[0].kwargs["pass_fds"], (71,))
        self.assertEqual(launch.call_args_list[0].kwargs["stdout"], 3)
        self.assertEqual(launch.call_args_list[1].kwargs["pass_fds"], (72,))
        self.assertEqual(launch.call_args_list[1].kwargs["stdin"], 4)
        self.assertEqual(launch.call_args_list[1].kwargs["stdout"], 5)
        self.assertTrue(session.bridges_alive())
        # Avoid closing the injected fake FD numbers; only lifecycle is under test.
        session.pipewire_fd = None
        session.eis_fd = None
        session.close()
        media.terminate.assert_called_once()
        input_helper.terminate.assert_called_once()

    def test_partial_bridge_launch_retires_media_child(self):
        session = portal.PortalSession(Mock())
        session.stream = portal.StreamIdentity(7, 101, "portal-region-1")
        session.pipewire_fd = 71
        session.eis_fd = 72
        media = Mock()
        media.poll.return_value = None
        with patch.object(portal.os, "access", return_value=True), \
             patch.object(portal.os, "fstat"), \
             patch.object(portal.subprocess, "Popen",
                          side_effect=[media, OSError("private failure")]):
            with self.assertRaisesRegex(RuntimeError, "PORTAL_BRIDGE_FAILED"):
                session.launch_bridges()
        media.terminate.assert_called_once()
        session.pipewire_fd = None
        session.eis_fd = None

    def test_probe_rejects_pre_v6_screencast_before_consent(self):
        session = portal.PortalSession(Mock())
        session._property = Mock(side_effect=[4, 5])
        with self.assertRaisesRegex(RuntimeError, "PORTAL_STREAM_SERIAL_UNAVAILABLE"):
            session.probe()
        self.assertEqual(session._property.call_count, 2)

    def test_stream_requires_virtual_source_serial_and_input_region(self):
        self.assertEqual(portal.parse_virtual_stream(virtual_stream()).pipewire_serial, 101)
        for field, replacement in (
            ("source_type", 1), ("pipewire-serial", 0), ("mapping_id", ""),
        ):
            with self.subTest(field=field):
                result = virtual_stream()
                result["streams"][0][1][field] = replacement
                with self.assertRaises(RuntimeError):
                    portal.parse_virtual_stream(result)

    def test_monitor_stream_requires_exactly_one_monitor_with_serial_and_mapping(self):
        result = virtual_stream()
        result["streams"][0][1]["source_type"] = 1
        self.assertEqual(portal.parse_stream(result, 1).mapping_id, "portal-region-1")
        # A virtual stream is never accepted as a physical monitor, and vice versa.
        with self.assertRaisesRegex(RuntimeError, "PORTAL_SOURCE_NOT_MONITOR"):
            portal.parse_stream(virtual_stream(), 1)
        with self.assertRaisesRegex(RuntimeError, "PORTAL_SOURCE_NOT_VIRTUAL"):
            portal.parse_stream(result, 4)
        for streams in ([], [result["streams"][0], result["streams"][0]]):
            with self.subTest(count=len(streams)):
                with self.assertRaisesRegex(RuntimeError, "PORTAL_STREAM_COUNT_INVALID"):
                    portal.parse_stream({"streams": streams}, 1)
        for field, replacement in (("pipewire-serial", 0), ("mapping_id", "")):
            with self.subTest(field=field):
                bad = virtual_stream()
                bad["streams"][0][1]["source_type"] = 1
                bad["streams"][0][1][field] = replacement
                with self.assertRaises(RuntimeError):
                    portal.parse_stream(bad, 1)

    def test_monitor_probe_requires_monitor_source_type_before_consent(self):
        session = portal.PortalSession(Mock(), portal.SOURCE_MONITOR)
        session._property = Mock(side_effect=[4])  # virtual only
        with self.assertRaisesRegex(RuntimeError, "PORTAL_MONITOR_UNAVAILABLE"):
            session.probe()
        self.assertEqual(session._property.call_count, 1)
        # The default owner still requires the virtual source.
        default = portal.PortalSession(Mock())
        default._property = Mock(side_effect=[1])
        with self.assertRaisesRegex(RuntimeError, "PORTAL_VIRTUAL_UNAVAILABLE"):
            default.probe()

    def test_unknown_source_type_is_rejected(self):
        with self.assertRaises(ValueError):
            portal.PortalSession(Mock(), 2)

    def test_request_subscribes_before_fast_response(self):
        bus = FakeBus()
        session = portal.PortalSession(bus)
        response = session._request(portal.REMOTE_DESKTOP, "CreateSession", "(a{sv})", ({},))
        self.assertTrue(bus.subscribed_before_call)
        self.assertEqual(response["session_handle"],
                         "/org/freedesktop/portal/desktop/session/1_1/s1")
        self.assertIsNone(bus.callback)

    def test_response_before_method_return_is_buffered_by_exact_path(self):
        bus = FakeBus()
        bus.response_synchronous = True
        bus.extra_unmatched_response = True
        session = portal.PortalSession(bus)
        response = session._request(portal.REMOTE_DESKTOP, "CreateSession", "(a{sv})", ({},))
        self.assertEqual(response["session_handle"],
                         "/org/freedesktop/portal/desktop/session/1_1/s1")

    def test_creator_disconnect_cancels_pending_consent(self):
        bus = FakeBus()
        session = portal.PortalSession(bus)
        bus.cancel_on_call = lambda: (session.close(), GLib.SOURCE_REMOVE)[1]
        with self.assertRaisesRegex(RuntimeError, "PORTAL_SESSION_CLOSED"):
            session._request(portal.REMOTE_DESKTOP, "CreateSession", "(a{sv})", ({},))
        self.assertTrue(bus.closed_request)
        self.assertIsNone(bus.callback)

    def test_failed_fd_acquisition_retires_session_and_first_fd(self):
        session = portal.PortalSession(Mock())
        session.bus.is_closed.return_value = False
        session.probe = Mock()
        session._request = Mock(side_effect=[
            {"session_handle": "/org/freedesktop/portal/desktop/session/1_1/s1"},
            {}, {}, virtual_stream(),
        ])
        session.bus.signal_subscribe.return_value = 10
        read_fd, write_fd = os.pipe()
        session._take_fd = Mock(side_effect=[read_fd, RuntimeError("PORTAL_FD_MISSING")])
        session._call = Mock()
        try:
            with self.assertRaises(RuntimeError):
                session.start()
            self.assertTrue(session.closed)
            with self.assertRaises(OSError):
                os.fstat(read_fd)
            session._call.assert_called_once()
            self.assertEqual(session._call.call_args.args[0],
                             "/org/freedesktop/portal/desktop/session/1_1/s1")
        finally:
            os.close(write_fd)

    def test_unix_fd_list_handle_is_resolved_locally(self):
        read_fd, write_fd = os.pipe()
        fd_list = Gio.UnixFDList.new()
        handle = fd_list.append(read_fd)
        bus = Mock()
        bus.call_with_unix_fd_list_sync.return_value = (
            GLib.Variant("(h)", (handle,)), fd_list,
        )
        session = portal.PortalSession(bus)
        session.session_path = "/org/freedesktop/portal/desktop/session/1_1/s1"
        try:
            owned_fd = session._take_fd(portal.SCREENCAST, "OpenPipeWireRemote")
            self.assertNotEqual(owned_fd, read_fd)
            os.fstat(owned_fd)
            os.close(owned_fd)
        finally:
            os.close(read_fd)
            os.close(write_fd)

    def test_one_stale_descriptor_does_not_strand_other_fd_or_session(self):
        stale, stale_writer = os.pipe()
        live, live_writer = os.pipe()
        os.close(stale)
        session = portal.PortalSession(Mock())
        session.eis_fd = stale
        session.pipewire_fd = live
        session.session_path = "/org/freedesktop/portal/desktop/session/1_1/s1"
        session._call = Mock()
        try:
            session.close()
            with self.assertRaises(OSError):
                os.fstat(live)
            session._call.assert_called_once()
        finally:
            os.close(stale_writer)
            os.close(live_writer)


if __name__ == "__main__":
    unittest.main()
