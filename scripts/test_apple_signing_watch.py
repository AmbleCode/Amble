"""Watch profile loading in apple-signing.py, with made-up profiles. Run: python3 -B scripts/test_apple_signing_watch.py"""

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
        self.assertIn('if os.environ.get("LYRE_WATCH_COMPANION") == "1":\n        metadata["watch"] = install_watch_profiles(', source)


if __name__ == "__main__":
    unittest.main()
