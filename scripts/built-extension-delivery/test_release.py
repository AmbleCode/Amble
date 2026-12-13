"""Exercise public staging using actual deterministic archives; no network or publication."""

import copy
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile
from unittest.mock import patch

import delivery
import release


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        parent = delivery.ROOT / "output/extension-downloads-20261019/fixtures"
        parent.mkdir(parents=True, exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=parent)
        self.root = Path(self.temporary.name)
        self.prepared = self.root / "prepared"
        (self.prepared / "packages").mkdir(parents=True)
        self.contents = {"LICENSE": b"Fixture license", "index.client.tsx": b"export default () => {}"}
        self.product = {"id": "test-extension", "version": "1.0.0", "directory": "fixture",
                        "sourceDigest": "fixture", "members": delivery.member_manifest(self.contents),
                        "delivery": "candidate", "blockers": [], "compatibilityGaps": [], "distributionGaps": []}
        self.archive = delivery.create_zip(self.prepared / "packages", self.product, self.contents)
        self.target = {"ambleVersion": "0.1.8", "foundationVersion": "0.11.2"}
        self.inputs = {"target": self.target, "hostInputs": [], "noticeInputs": [], "products": [copy.deepcopy(self.product)]}
        self.plan = {"schemaVersion": 1, "releaseVersion": "0.1.8", "target": self.target,
                     "inputSha256": delivery.digest(delivery.canonical(self.inputs)),
                     "products": [self.product], "archives": [self.archive]}
        self.accepted = {"schemaVersion": 1, "releaseVersion": "0.1.8",
                         "inputSha256": self.plan["inputSha256"], "products": {"test-extension": {
                             "sha256": self.archive["sha256"], "checks": {name: [{
                                 "path": "evidence.md", "sha256": delivery.digest(b"Recorded fixture acceptance")
                             }] for name in release.CHECKS}}}}
        self.acceptance = self.root / "acceptance.json"
        for name, value in [(release.CATALOG, [self.product]),
                            ("scripts/built-extension-delivery/inventory.json", {}),
                            ("app/packages/server/package.json", {"version": "0.11.2"})]:
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(value))
        (self.root / "evidence.md").write_bytes(b"Recorded fixture acceptance")
        self.audit = patch.object(delivery, "audit", side_effect=lambda *_: ({
            "products": [copy.deepcopy(self.product)], "hostInputs": [], "noticeInputs": []}, {}))
        self.audit.start()
        self.save()

    def tearDown(self):
        self.audit.stop()
        self.assertTrue(self.root.is_relative_to(delivery.ROOT / "output/extension-downloads-20261019"))
        self.temporary.cleanup()

    def save(self):
        for target, value in [(self.prepared / "release-plan.json", self.plan),
                              (self.prepared / "release-inputs.json", self.inputs),
                              (self.acceptance, self.accepted)]:
            target.write_text(json.dumps(value))

    def check(self):
        return release.check(self.root, self.prepared, self.acceptance, "0.1.8")

    def denied(self, message):
        with self.assertRaisesRegex(delivery.DeliveryError, message):
            self.check()

    def test_complete_release_has_zip_checksum_manifest_and_instructions(self):
        output = self.root / "public"
        names = release.stage(self.root, self.prepared, self.acceptance, output, "0.1.8")
        self.assertEqual(set(names), {"test-extension-1.0.0.zip", "amble-extensions.json",
                                     "SHA256SUMS-extensions.txt", "INSTALL-extensions.txt"})
        self.assertEqual((output / self.archive["archive"]).read_bytes(),
                         (self.prepared / "packages" / self.archive["archive"]).read_bytes())
        manifest = json.loads((output / "amble-extensions.json").read_text())["extensions"][0]
        self.assertEqual(manifest["sha256"], self.archive["sha256"])
        self.assertEqual(manifest["url"], "https://github.com/AmbleCode/amble-releases/releases/download/v0.1.8/test-extension-1.0.0.zip")
        self.assertIn(self.archive["sha256"], (output / "SHA256SUMS-extensions.txt").read_text())
        self.assertIn("Settings > Plugins", (output / "INSTALL-extensions.txt").read_text())

    def test_missing_package_is_denied(self):
        self.plan["archives"] = []
        self.save()
        self.denied("Missing or duplicate")

    def test_renamed_download_is_denied(self):
        self.archive["archive"] = "different.zip"
        self.save()
        self.denied("Archive filename differs")

    def test_wrong_compatibility_target_is_denied(self):
        self.plan["target"] = {**self.target, "ambleVersion": "0.1.7"}
        self.save()
        self.denied("Qualification target differs")

    def test_public_staging_rejects_extra_or_modified_files(self):
        output = self.root / "public"
        release.stage(self.root, self.prepared, self.acceptance, output, "0.1.8")
        release.verify_staged(self.root, self.prepared, self.acceptance, output, "0.1.8")
        extra = output / "private-receipt.json"
        extra.write_bytes(b"private")
        with self.assertRaisesRegex(delivery.DeliveryError, "Unexpected public extension files"):
            release.verify_staged(self.root, self.prepared, self.acceptance, output, "0.1.8")
        extra.unlink()
        (output / "amble-extensions.json").write_bytes(b"tampered")
        with self.assertRaisesRegex(delivery.DeliveryError, "Public staged bytes changed"):
            release.verify_staged(self.root, self.prepared, self.acceptance, output, "0.1.8")

    def test_staged_archive_uses_the_package_limit_and_other_files_the_file_limit(self):
        import random
        source = random.Random(1)
        self.contents.update({f"part{index}.bin": source.randbytes(900) for index in range(6)})
        self.product["members"] = delivery.member_manifest(self.contents)
        for leftover in (self.prepared / "packages").iterdir():
            leftover.unlink()
        self.archive.update(delivery.create_zip(self.prepared / "packages", self.product, self.contents))
        self.inputs["products"] = [copy.deepcopy(self.product)]
        self.plan["inputSha256"] = delivery.digest(delivery.canonical(self.inputs))
        self.accepted["inputSha256"] = self.plan["inputSha256"]
        self.accepted["products"]["test-extension"]["sha256"] = self.archive["sha256"]
        self.save()
        output = self.root / "public"
        release.stage(self.root, self.prepared, self.acceptance, output, "0.1.8")
        size = (output / self.archive["archive"]).stat().st_size
        arguments = (self.root, self.prepared, self.acceptance, output, "0.1.8")
        with patch.object(delivery, "MAX_MEMBER", 2000):
            self.assertGreater(size, delivery.MAX_MEMBER)
            release.verify_staged(*arguments)
            (output / "INSTALL-extensions.txt").write_bytes(b"x" * 2001)
            with self.assertRaisesRegex(delivery.DeliveryError, "OVERSIZED"):
                release.verify_staged(*arguments)

    def test_real_size_limits_still_reject_an_oversized_file_and_archive(self):
        self.assertEqual((delivery.MAX_MEMBER, delivery.MAX_TOTAL), (20 * 1024 * 1024, 50 * 1024 * 1024))
        output = self.root / "public"
        release.stage(self.root, self.prepared, self.acceptance, output, "0.1.8")
        member = self.root / "member.bin"
        with member.open("wb") as stream:
            stream.truncate(delivery.MAX_MEMBER + 1)
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_MEMBER_OVERSIZED"):
            delivery.capture(self.root, ["member.bin"])
        with (output / self.archive["archive"]).open("r+b") as stream:
            stream.truncate(delivery.MAX_TOTAL + 1)
        with self.assertRaisesRegex(delivery.DeliveryError, "OVERSIZED"):
            release.verify_staged(self.root, self.prepared, self.acceptance, output, "0.1.8")
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_PACKAGE_OVERSIZED"):
            delivery.inspect_zip(output / self.archive["archive"], self.archive)

    def test_duplicate_package_is_denied(self):
        self.plan["archives"].append(self.archive)
        self.save()
        self.denied("Missing or duplicate")

    def test_held_incompatible_and_legal_gaps_are_denied(self):
        for field in ["blockers", "compatibilityGaps", "distributionGaps"]:
            with self.subTest(field=field):
                self.product[field] = ["unresolved"]
                self.save()
                self.denied("held or incompatible")
                self.product[field] = []

    def withhold(self, catalog_status):
        held = copy.deepcopy(self.product)
        held.update({"id": "held-extension", "compatibilityGaps": ["unresolved"]})
        self.plan["products"].append(held)
        self.inputs["products"].append(copy.deepcopy(held))
        self.plan["inputSha256"] = delivery.digest(delivery.canonical(self.inputs))
        self.accepted["inputSha256"] = self.plan["inputSha256"]
        self.audit.stop()
        self.audit = patch.object(delivery, "audit", side_effect=lambda *_: ({
            "products": [copy.deepcopy(self.product), copy.deepcopy(held)],
            "hostInputs": [], "noticeInputs": []}, {}))
        self.audit.start()
        (self.root / release.CATALOG).write_text(json.dumps([
            self.product, {**held, "status": catalog_status}]))
        (self.root / "scripts/built-extension-delivery/inventory.json").write_text(json.dumps({
            "withheldFromRelease": [{"id": "held-extension", "releaseVersion": "0.1.8", "reason": "Owner decision"}]}))
        self.save()

    def test_withheld_held_product_needs_no_download_or_acceptance(self):
        self.withhold("held")
        self.check()

    def test_withheld_product_must_be_shown_as_held(self):
        self.withhold("available")
        self.denied("shown as held")

    def test_stale_source_and_host_policy_are_denied(self):
        self.plan["products"] = [copy.deepcopy(self.product)]
        self.product["sourceDigest"] = "changed source"
        self.save()
        self.denied("Package or delivery policy changed")

    def test_tampered_zip_is_denied(self):
        (self.prepared / "packages" / self.archive["archive"]).write_bytes(b"tampered")
        self.denied("DELIVERY_ARCHIVE_TAMPERED")

    def test_stale_receipt_and_version_are_denied(self):
        self.accepted["inputSha256"] = "old"
        self.save()
        self.denied("stale inputs")
        self.accepted["inputSha256"] = self.plan["inputSha256"]
        self.plan["releaseVersion"] = "0.1.7"
        self.save()
        self.denied("Release version differs")

    def test_missing_and_changed_acceptance_evidence_are_denied(self):
        for name in release.CHECKS:
            original = self.accepted["products"]["test-extension"]["checks"].pop(name)
            self.save()
            self.denied("lacks " + name)
            self.accepted["products"]["test-extension"]["checks"][name] = original
        self.save()
        (self.root / "evidence.md").write_bytes(b"Changed")
        self.denied("Acceptance evidence changed")

    def test_missing_acceptance_and_stale_archive_qualification_are_denied(self):
        self.acceptance.unlink()
        self.denied("acceptance is missing")
        self.accepted["products"]["test-extension"]["sha256"] = "old"
        self.save()
        self.denied("stale archive bytes")

    def test_public_verification_detects_missing_and_tampered_downloads(self):
        output = self.root / "public"
        release.stage(self.root, self.prepared, self.acceptance, output, "0.1.8")
        public = {p.name: p.read_bytes() for p in output.iterdir()}
        def fetch(url):
            if url.startswith("https://api.github.com/"):
                return json.dumps({"tag_name": "v0.1.8", "draft": False, "prerelease": False, "assets": [
                    {"name": name, "size": len(content)} for name, content in public.items()]}).encode()
            return public[url.rsplit("/", 1)[1]]
        release.verify_public(output, "0.1.8", fetch)
        with self.assertRaisesRegex(delivery.DeliveryError, "wrong pre-release state"):
            release.verify_public(output, "0.1.8", fetch, prerelease=True)
        def prereleased(url):
            content = fetch(url)
            if url.startswith("https://api.github.com/"):
                return json.dumps({**json.loads(content), "prerelease": True}).encode()
            return content
        release.verify_public(output, "0.1.8", prereleased, prerelease=True)
        with self.assertRaisesRegex(delivery.DeliveryError, "wrong pre-release state"):
            release.verify_public(output, "0.1.8", prereleased)
        public[self.archive["archive"]] = b"x" * len(public[self.archive["archive"]])
        with self.assertRaisesRegex(delivery.DeliveryError, "bytes differ"):
            release.verify_public(output, "0.1.8", fetch)
        public.pop(self.archive["archive"])
        with self.assertRaisesRegex(delivery.DeliveryError, "missing or has a different size"):
            release.verify_public(output, "0.1.8", fetch)

    def earlier_release(self):
        output = self.root / "earlier"
        manifest_member = {"test-extension/paseo-plugin.json": json.dumps({"requirements": {"paseo": "<1.0.0"}}).encode()}
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            for name, content in manifest_member.items():
                archive.writestr(name, content)
        content = buffer.getvalue()
        name = "test-extension-1.0.0.zip"
        served = {name: content, "amble-extensions.json": json.dumps({
            "schemaVersion": 1, "releaseVersion": "0.1.7", "extensions": [{
                "id": "test-extension", "version": "1.0.0", "name": name, "bytes": len(content),
                "sha256": delivery.digest(content), "url": "unused"}]}).encode()}
        def fetch(url):
            if url.startswith("https://api.github.com/"):
                return json.dumps({"tag_name": "v0.1.7", "draft": False}).encode()
            return served[url.rsplit("/", 1)[1]]
        return output, served, fetch

    def test_carried_downloads_keep_their_bytes_under_the_new_release(self):
        output, served, fetch = self.earlier_release()
        release.carry(self.root, output, "0.1.8", "0.1.7", fetch, lambda *_: True)
        self.assertEqual((output / "test-extension-1.0.0.zip").read_bytes(), served["test-extension-1.0.0.zip"])
        manifest = json.loads((output / "amble-extensions.json").read_text())
        self.assertEqual(manifest["releaseVersion"], "0.1.8")
        self.assertIn("/download/v0.1.8/", manifest["extensions"][0]["url"])

    def test_carry_refuses_incompatible_changed_and_missing_downloads(self):
        output, served, fetch = self.earlier_release()
        with self.assertRaisesRegex(delivery.DeliveryError, "does not accept this release"):
            release.carry(self.root, output, "0.1.8", "0.1.7", fetch, lambda *_: False)
        served["test-extension-1.0.0.zip"] += b"x"
        with self.assertRaisesRegex(delivery.DeliveryError, "differs from its manifest"):
            release.carry(self.root, output, "0.1.8", "0.1.7", fetch, lambda *_: True)
        (self.root / release.CATALOG).write_text(json.dumps([self.product, {"id": "other", "version": "1.0.0"}]))
        with self.assertRaisesRegex(delivery.DeliveryError, "differ from the catalog"):
            release.carry(self.root, output, "0.1.8", "0.1.7", fetch, lambda *_: True)
        self.assertFalse(output.exists())

    def test_carry_applies_the_real_host_range_rules(self):
        target = {"ambleVersion": "0.2.5", "foundationVersion": "0.19.0-beta.1"}
        root = delivery.ROOT
        self.assertTrue(release.host_accepts(root, {"paseo": ">=0.11.2 <1.0.0", "lyre": ">=0.1.9 <1.0.0"}, target))
        self.assertFalse(release.host_accepts(root, {"paseo": ">=0.11.2 <0.12.0"}, target))
        self.assertFalse(release.host_accepts(root, {}, target))


if __name__ == "__main__":
    unittest.main()
