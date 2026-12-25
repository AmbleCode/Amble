"""Watch and phone widgets profile loading in apple-signing.py, with made-up profiles. Run: python3 -B scripts/test_apple_signing_watch.py"""

import base64
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import plistlib
import tempfile
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location("apple_signing", Path(__file__).with_name("apple-signing.py"))
signing = importlib.util.module_from_spec(spec)
spec.loader.exec_module(signing)

TEAM = "TEAM123456"
CERTIFICATE_BYTES = b"made-up certificate"
CERTIFICATE = hashlib.sha1(CERTIFICATE_BYTES).hexdigest().upper()
APP, WIDGETS = signing.WATCH_BUNDLE_IDS


def profile(bundle_id, number=1, **changes):
    entitlements = {"application-identifier": f"{TEAM}.{bundle_id}",
                    "com.apple.developer.team-identifier": TEAM, "get-task-allow": False}
    return {"TeamIdentifier": [TEAM], "UUID": f"00000000-0000-0000-0000-{number:012d}",
            "ExpirationDate": datetime.datetime(2999, 1, 1), "Entitlements": entitlements,
            "DeveloperCertificates": [CERTIFICATE_BYTES], **changes}


class WatchProfileTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.home = Path(temporary.name) / "home"
        self.directory = Path(temporary.name) / "signing"
        self.directory.mkdir()
        self.state = {"keychains": [], "profiles": []}

    def load(self, app, widgets, distribution="app-store"):
        values = {name: base64.b64encode(plistlib.dumps(value)).decode()
                  for name, value in zip(signing.WATCH_PROFILE_SECRETS.values(), (app, widgets))}
        # The made-up profiles are plain plists, so "security cms -D" is a file read.
        with mock.patch.dict(os.environ, values), mock.patch.object(Path, "home", return_value=self.home), \
                mock.patch.object(signing, "command", lambda *args: Path(args[-1]).read_bytes()):
            return signing.install_watch_profiles(self.directory, TEAM, CERTIFICATE, distribution, self.state)

    def test_uses_the_two_agreed_secret_names(self):
        self.assertEqual(signing.WATCH_PROFILE_SECRETS, {
            "net.lyrestudio.lyre.watchkitapp": "IOS_WATCH_APP_STORE_PROFILE_BASE64",
            "net.lyrestudio.lyre.watchkitapp.widgets": "IOS_WATCH_WIDGETS_APP_STORE_PROFILE_BASE64"})

    def test_installs_both_profiles_and_cleanup_removes_them(self):
        installed = self.load(profile(APP, 1), profile(WIDGETS, 2))
        self.assertEqual(installed, {APP: profile(APP, 1)["UUID"], WIDGETS: profile(WIDGETS, 2)["UUID"]})
        self.assertEqual(len(self.state["profiles"]), 4)
        self.assertTrue(all(Path(path).is_file() for path in self.state["profiles"]))
        options = signing.export_options(TEAM, profile(APP, 3)["UUID"], CERTIFICATE, "app-store", watch_profiles=installed)
        self.assertEqual(set(options["provisioningProfiles"]), {signing.BUNDLE_ID, APP, WIDGETS})
        self.assertEqual(json.loads((self.directory / "state.json").read_text()), self.state)
        with mock.patch.object(signing, "command", lambda *args: b""):
            signing.cleanup(self.directory)
        self.assertFalse(any(Path(path).exists() for path in self.state["profiles"]))
        self.assertFalse(self.directory.exists())

    def test_rejects_wrong_profiles_naming_only_the_secret_and_app_id(self):
        development = profile(APP)
        development["Entitlements"]["get-task-allow"] = True
        cases = {
            "not for App ID": profile(WIDGETS),
            "distribution certificate": profile(APP, DeveloperCertificates=[b"another certificate"]),
            "has expired": profile(APP, ExpirationDate=datetime.datetime(2000, 1, 1)),
            "not an App Store profile": development,
        }
        for expected, value in cases.items():
            with self.subTest(expected), self.assertRaises(ValueError) as caught:
                self.load(value, profile(WIDGETS, 2))
            message = str(caught.exception)
            self.assertIn(expected, message)
            self.assertTrue(message.startswith("IOS_WATCH_APP_STORE_PROFILE_BASE64: "))
            for private in (TEAM, value["UUID"], CERTIFICATE):
                self.assertNotIn(private, message)
        self.assertEqual(self.state["profiles"], [])

    def test_names_the_widget_secret_and_keeps_the_first_copy_for_cleanup(self):
        with self.assertRaisesRegex(ValueError, "^IOS_WATCH_WIDGETS_APP_STORE_PROFILE_BASE64: "):
            self.load(profile(APP, 1), profile(APP, 2))
        self.assertEqual(len(self.state["profiles"]), 2)

    def test_requires_app_store_distribution(self):
        with self.assertRaisesRegex(ValueError, "App Store distribution only"):
            self.load(profile(APP, 1), profile(WIDGETS, 2), distribution="ad-hoc")

    def test_install_reads_the_watch_secrets_only_behind_the_switch(self):
        source = Path(signing.__file__).read_text(encoding="utf-8")
        self.assertEqual(source.count("install_watch_profiles("), 2)
        self.assertIn('if os.environ.get("AMBLE_WATCH_COMPANION") == "1":\n        metadata["watch"] = install_watch_profiles(', source)


# The phone widgets extension (AMBLE_WIDGETS=1) uses the same App Store profile checks.
PHONE_WIDGETS = signing.WIDGETS_BUNDLE_ID
WIDGETS_SECRET = signing.WIDGETS_PROFILE_SECRET


def widgets_profile(bundle_id=None, number=1, **changes):
    bundle_id = bundle_id or PHONE_WIDGETS
    entitlements = {"application-identifier": f"{TEAM}.{bundle_id}",
                    "com.apple.developer.team-identifier": TEAM, "get-task-allow": False,
                    "com.apple.security.application-groups": [signing.APP_GROUP]}
    return {"TeamIdentifier": [TEAM], "UUID": f"00000000-0000-0000-0000-{number:012d}",
            "ExpirationDate": datetime.datetime(2999, 1, 1), "Entitlements": entitlements,
            "DeveloperCertificates": [CERTIFICATE_BYTES], **changes}


def read_file(*args):
    # The made-up profiles are plain plists, so "security cms -D" is a file read.
    return Path(args[-1]).read_bytes()


class WidgetsProfileTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.home = self.root / "home"
        self.directory = self.root / "signing"
        self.directory.mkdir()
        self.state = {"keychains": [], "profiles": []}

    def load(self, value, distribution="app-store"):
        secret = base64.b64encode(plistlib.dumps(value)).decode()
        with mock.patch.dict(os.environ, {WIDGETS_SECRET: secret}), mock.patch.object(Path, "home", return_value=self.home), \
                mock.patch.object(signing, "command", read_file):
            return signing.install_widgets_profile(self.directory, TEAM, CERTIFICATE, distribution, self.state)

    def test_uses_the_agreed_app_id_and_secret_name(self):
        self.assertEqual(PHONE_WIDGETS, "net.lyrestudio.lyre.widgets")
        self.assertEqual(WIDGETS_SECRET, "IOS_WIDGETS_APP_STORE_PROFILE_BASE64")

    def test_installs_the_profile_adds_it_to_the_export_and_cleanup_removes_it(self):
        installed = self.load(widgets_profile(number=7))
        self.assertEqual(installed, {PHONE_WIDGETS: widgets_profile(number=7)["UUID"]})
        self.assertEqual(len(self.state["profiles"]), 2)
        self.assertTrue(all(Path(path).is_file() for path in self.state["profiles"]))
        options = signing.export_options(TEAM, widgets_profile(signing.BUNDLE_ID, 3)["UUID"], CERTIFICATE, "app-store",
                                         widgets_profiles=installed)
        self.assertEqual(options["provisioningProfiles"],
                         {signing.BUNDLE_ID: widgets_profile(signing.BUNDLE_ID, 3)["UUID"], PHONE_WIDGETS: installed[PHONE_WIDGETS]})
        self.assertEqual(json.loads((self.directory / "state.json").read_text()), self.state)
        with mock.patch.object(signing, "command", lambda *args: b""):
            signing.cleanup(self.directory)
        self.assertFalse(any(Path(path).exists() for path in self.state["profiles"]))

    def test_rejects_wrong_profiles_naming_only_the_secret_and_app_id(self):
        development = widgets_profile()
        development["Entitlements"]["get-task-allow"] = True
        missing_group = widgets_profile()
        missing_group["Entitlements"].pop("com.apple.security.application-groups")
        cases = {
            "not for App ID": widgets_profile(signing.BUNDLE_ID),
            "distribution certificate": widgets_profile(DeveloperCertificates=[b"another certificate"]),
            "has expired": widgets_profile(ExpirationDate=datetime.datetime(2000, 1, 1)),
            "not an App Store profile": development,
            "belongs to another team": widgets_profile(TeamIdentifier=["OTHER12345"]),
            "lacks App Group": missing_group,
        }
        for expected, value in cases.items():
            with self.subTest(expected), self.assertRaises(ValueError) as caught:
                self.load(value)
            message = str(caught.exception)
            self.assertIn(expected, message)
            self.assertTrue(message.startswith(f"{WIDGETS_SECRET}: "))
            for private in (TEAM, value["UUID"], CERTIFICATE):
                self.assertNotIn(private, message)
        self.assertEqual(self.state["profiles"], [])

    def test_rejects_an_unreadable_profile_without_echoing_it(self):
        with mock.patch.dict(os.environ, {WIDGETS_SECRET: base64.b64encode(b"not a plist").decode()}), \
                mock.patch.object(signing, "command", read_file), self.assertRaises(ValueError) as caught:
            signing.install_widgets_profile(self.directory, TEAM, CERTIFICATE, "app-store", self.state)
        self.assertEqual(str(caught.exception), f"{WIDGETS_SECRET}: not a readable provisioning profile for {PHONE_WIDGETS}.")

    def test_requires_app_store_distribution(self):
        with self.assertRaisesRegex(ValueError, "App Store distribution only"):
            self.load(widgets_profile(), distribution="ad-hoc")

    def test_export_accepts_only_the_widgets_app_id(self):
        uuid = widgets_profile()["UUID"]
        with self.assertRaisesRegex(ValueError, "<app>.widgets"):
            signing.export_options(TEAM, uuid, CERTIFICATE, "app-store", widgets_profiles={PHONE_WIDGETS + "x": uuid})
        with self.assertRaisesRegex(ValueError, "UUID is invalid"):
            signing.export_options(TEAM, uuid, CERTIFICATE, "app-store", widgets_profiles={PHONE_WIDGETS: "nope"})

    def test_install_reads_the_widgets_secret_only_behind_the_switch(self):
        source = Path(signing.__file__).read_text(encoding="utf-8")
        self.assertEqual(source.count("install_widgets_profile("), 2)
        self.assertEqual(source.count("WIDGETS_PROFILE_SECRET"), 5)
        self.assertIn('if os.environ.get("AMBLE_WIDGETS") == "1":\n        metadata["widgets"] = install_widgets_profile(',
                      source)


class WidgetsVerifyTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.app = Path(temporary.name) / "Amble.app"
        self.extension = self.app / "PlugIns" / "AmbleWidgets.appex"
        self.extension.mkdir(parents=True)
        self.metadata = {"team": TEAM, "certificate": CERTIFICATE, "buildNumber": "18000060",
                         "widgets": {PHONE_WIDGETS: widgets_profile(number=5)["UUID"]}}
        self.write(info={"CFBundleIdentifier": PHONE_WIDGETS, "CFBundleVersion": "18000060"}, embedded=widgets_profile(number=5))
        self.entitlements = {
            "application-identifier": f"{TEAM}.{PHONE_WIDGETS}",
            "get-task-allow": False,
            "com.apple.security.application-groups": [signing.APP_GROUP],
        }

    def write(self, info=None, embedded=None):
        if info is not None:
            (self.extension / "Info.plist").write_bytes(plistlib.dumps(info))
        if embedded is not None:
            (self.extension / "embedded.mobileprovision").write_bytes(plistlib.dumps(embedded))

    def command(self, *args):
        if args[0] == "codesign":
            return plistlib.dumps(self.entitlements)
        return read_file(*args)

    def verify(self, lane="1"):
        with mock.patch.dict(os.environ, {"AMBLE_WIDGETS": lane}), mock.patch.object(signing, "command", self.command):
            return signing.verify_widgets_extension(self.app, self.metadata)

    def test_off_lane_checks_nothing(self):
        self.assertFalse(self.verify(lane=""))

    def test_accepts_the_installed_profile(self):
        self.assertTrue(self.verify())

    def test_rejects_a_missing_or_mismatched_extension(self):
        cases = [
            ("without the AmbleWidgets.appex", lambda: (self.extension / "Info.plist").unlink()
             or (self.extension / "embedded.mobileprovision").unlink() or self.extension.rmdir()),
            ("app ID mismatch", lambda: self.write(info={"CFBundleIdentifier": PHONE_WIDGETS + ".x", "CFBundleVersion": "18000060"})),
            ("build number mismatch", lambda: self.write(info={"CFBundleIdentifier": PHONE_WIDGETS, "CFBundleVersion": "1"})),
            ("different widgets profile", lambda: self.write(embedded=widgets_profile(number=6))),
            ("Signed widgets extension app ID mismatch", lambda: self.entitlements.update(
                {"application-identifier": f"{TEAM}.{signing.BUNDLE_ID}"})),
            ("development debugging", lambda: self.entitlements.update({"get-task-allow": True})),
            ("Signed widgets extension is missing the App Group",
             lambda: self.entitlements.pop("com.apple.security.application-groups")),
        ]
        for expected, change in cases:
            with self.subTest(expected):
                self.setUp()
                change()
                with self.assertRaisesRegex(ValueError, expected):
                    self.verify()


class ShareProfileTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.home = Path(temporary.name) / "home"
        self.directory = Path(temporary.name) / "signing"
        self.directory.mkdir()
        self.state = {"keychains": [], "profiles": []}

    def profile(self, **changes):
        value = widgets_profile(signing.SHARE_EXTENSION_ID, number=9)
        value["Entitlements"]["com.apple.security.application-groups"] = [signing.APP_GROUP]
        value.update(changes)
        return value

    def load(self, value, distribution="app-store"):
        secret = base64.b64encode(plistlib.dumps(value)).decode()
        with mock.patch.dict(os.environ, {signing.SHARE_EXTENSION_PROFILE_SECRET: secret}), \
                mock.patch.object(Path, "home", return_value=self.home), \
                mock.patch.object(signing, "command", read_file):
            return signing.install_share_extension_profile(self.directory, TEAM, CERTIFICATE, distribution, self.state)

    def test_uses_its_own_secret_and_app_id(self):
        self.assertEqual(signing.SHARE_EXTENSION_ID, "net.lyrestudio.lyre.share-extension")
        self.assertEqual(signing.SHARE_EXTENSION_PROFILE_SECRET, "IOS_SHARE_EXTENSION_APP_STORE_PROFILE_BASE64")

    def test_installs_profile_and_adds_it_to_export(self):
        installed = self.load(self.profile())
        self.assertEqual(installed, {signing.SHARE_EXTENSION_ID: self.profile()["UUID"]})
        options = signing.export_options(TEAM, widgets_profile(signing.BUNDLE_ID, 3)["UUID"], CERTIFICATE,
                                         "app-store", share_extension_profiles=installed)
        self.assertEqual(options["provisioningProfiles"][signing.SHARE_EXTENSION_ID], installed[signing.SHARE_EXTENSION_ID])

    def test_rejects_missing_app_group_and_wrong_app_id(self):
        missing_group = self.profile()
        missing_group["Entitlements"].pop("com.apple.security.application-groups")
        wrong_app_id = self.profile()
        wrong_app_id["Entitlements"]["application-identifier"] = f"{TEAM}.{signing.BUNDLE_ID}"
        for expected, value in [
            ("lacks App Group", missing_group),
            ("not for App ID", wrong_app_id),
            ("not an App Store profile", self.profile(ProvisionedDevices=["device"])),
        ]:
            with self.subTest(expected), self.assertRaisesRegex(ValueError, expected):
                self.load(value)

    def test_install_reads_profile_only_behind_share_flag(self):
        source = Path(signing.__file__).read_text(encoding="utf-8")
        self.assertEqual(source.count("install_share_extension_profile("), 2)
        self.assertIn('if os.environ.get("AMBLE_SHARE_IN") == "1":\n        metadata["shareExtension"] = install_share_extension_profile(', source)


if __name__ == "__main__":
    unittest.main()
