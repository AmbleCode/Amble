"""Small stdlib denial/regression suite. Run only when the shared-resource hold permits tests."""

import argparse
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import delivery


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        delivery.DEFAULT_OUTPUT.mkdir(parents=True, exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(prefix="tool-tests-", dir=delivery.DEFAULT_OUTPUT)
        self.root = Path(self.temporary.name).resolve()
        self.source = self.root / "source"
        self.source.mkdir()
        self.output = self.root / "output"
        self.output.mkdir()
        self.product = {"id": "sample", "version": "0.1.0"}
        (self.source / "LICENSE").write_text("retained notice\n", encoding="utf-8")
        (self.source / "index.client.tsx").write_text("export default () => {};\n", encoding="utf-8")
        self.contents = delivery.capture(self.source, ["index.client.tsx", "LICENSE"])

    def tearDown(self):
        # Windows cleanup stays inside this task's explicitly named output directory.
        self.assertTrue(self.root.is_relative_to(delivery.DEFAULT_OUTPUT.resolve()))
        self.temporary.cleanup()

    def test_traversal_and_ambiguous_member_names_are_denied(self):
        for name in ["../secret", "/absolute", "C:/secret", "a\\b", "a/../b", "a/./b", "a//b", "a/", "a\x00b",
                     "NUL", "con.txt", "client/trailing.", "client/trailing ", "client/*.ts"]:
            with self.subTest(name=name), self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_PATH_INVALID"):
                delivery.read_safe(self.source, name)

    def test_case_collisions_are_denied(self):
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_DUPLICATE_MEMBER"):
            delivery.capture(self.source, ["LICENSE", "license"])

    def test_missing_member_is_denied(self):
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_SOURCE_MISSING"):
            delivery.capture(self.source, ["missing"])

    def test_linked_member_is_denied_before_read(self):
        with patch.object(Path, "is_symlink", autospec=True, side_effect=lambda p: p.name == "LICENSE"):
            with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_LINK_DENIED"):
                delivery.read_safe(self.source, "LICENSE")

    def test_change_during_source_capture_is_denied(self):
        original_read = Path.read_bytes

        def change_file(file):
            content = original_read(file)
            file.write_text("a different and longer fixture notice\n", encoding="utf-8")
            return content

        with patch.object(Path, "read_bytes", autospec=True, side_effect=change_file):
            with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_SOURCE_CHANGED"):
                delivery.read_safe(self.source, "LICENSE")

    def test_member_bound_is_enforced_before_read(self):
        with patch.object(delivery, "MAX_MEMBER", 1):
            with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_MEMBER_OVERSIZED"):
                delivery.capture(self.source, ["LICENSE"])

    def test_serialization_is_independent_of_member_input_order(self):
        self.assertEqual(delivery.zip_bytes("sample", self.contents),
                         delivery.zip_bytes("sample", dict(reversed(list(self.contents.items())))))

    def test_exact_members_notices_and_source_bytes_survive_preparation(self):
        before = delivery.member_manifest(self.contents)
        receipt = delivery.create_zip(self.output, self.product, self.contents)
        archive = self.output / receipt["archive"]
        self.assertEqual(delivery.inspect_zip(archive, receipt)["members"], 2)
        self.assertEqual(before, delivery.member_manifest(delivery.capture(self.source, self.contents)))
        with ZipFile(archive) as bundle:
            self.assertEqual(bundle.read("sample/LICENSE"), self.contents["LICENSE"])

    def test_tampered_archive_digest_is_denied(self):
        receipt = delivery.create_zip(self.output, self.product, self.contents)
        archive = self.output / receipt["archive"]
        archive.write_bytes(archive.read_bytes() + b"changed")
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_ARCHIVE_TAMPERED"):
            delivery.inspect_zip(archive, receipt)

    def test_added_member_is_denied_even_if_outer_digest_is_updated(self):
        receipt = delivery.create_zip(self.output, self.product, self.contents)
        archive = self.output / receipt["archive"]
        with ZipFile(archive, "a") as bundle:
            bundle.writestr("sample/unlisted.ts", "unlisted")
        receipt["sha256"] = delivery.digest(archive.read_bytes())
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_ARCHIVE_MEMBERS_CHANGED"):
            delivery.inspect_zip(archive, receipt)

    def test_member_digest_mismatch_is_denied(self):
        receipt = delivery.create_zip(self.output, self.product, self.contents)
        receipt["members"][0]["sha256"] = "0" * 64
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_MEMBER_TAMPERED"):
            delivery.inspect_zip(self.output / receipt["archive"], receipt)

    def test_repeated_preparation_cannot_overwrite_a_receipt_or_archive(self):
        delivery.create_zip(self.output, self.product, self.contents)
        with self.assertRaises(FileExistsError):
            delivery.create_zip(self.output, self.product, self.contents)

    def test_perspective_policy_cannot_silently_gain_members(self):
        policy = {"products": [{"id": "research-perspective", "delivery": "held", "members": ["server/viewer-assets.ts"]}]}
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_HELD_POLICY_CHANGED"):
            delivery.check_classification(self.root, policy)

    def test_removed_withdrawn_prototype_is_not_a_required_product(self):
        (self.root / "app/extensions").mkdir(parents=True)
        (self.root / "app/plugin-examples").mkdir(parents=True)
        policy = {"products": [], "authorRecipes": [],
                  "withdrawn": [{"directory": "app/extensions/gitdesktop"}]}
        delivery.check_classification(self.root, policy)
        (self.root / "app/extensions/gitdesktop").mkdir()
        delivery.check_classification(self.root, policy)
        (self.root / "app/extensions/unclassified").mkdir()
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_INVENTORY_DRIFT"):
            delivery.check_classification(self.root, policy)

    def test_non_shipped_example_is_classified_but_never_a_product(self):
        (self.root / "app/extensions").mkdir(parents=True)
        (self.root / "app/extensions/video-editor").mkdir(parents=True)
        policy = {"products": [], "authorRecipes": [], "withdrawn": []}
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_INVENTORY_DRIFT"):
            delivery.check_classification(self.root, policy)
        policy["nonShippedExamples"] = ["app/extensions/video-editor"]
        delivery.check_classification(self.root, policy)

    def test_prepared_elsewhere_is_classified_but_never_a_product(self):
        (self.root / "app/extensions/amble-organization").mkdir(parents=True)
        policy = {"products": [], "authorRecipes": [], "withdrawn": [],
                  "preparedElsewhere": ["app/extensions/amble-organization"]}
        delivery.check_classification(self.root, policy)
        policy["products"] = [{"id": "amble-organization", "directory": "app/extensions/amble-organization",
                               "delivery": "candidate", "members": ["package.json"]}]
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_INVENTORY_DUPLICATE"):
            delivery.check_classification(self.root, policy)

    def test_add_on_shipped_with_the_app_is_classified_but_never_a_product(self):
        (self.root / "app/extensions/genui").mkdir(parents=True)
        policy = {"products": [], "authorRecipes": [], "withdrawn": [],
                  "shippedWithApp": ["app/extensions/genui"]}
        delivery.check_classification(self.root, policy)
        policy["products"] = [{"id": "genui", "directory": "app/extensions/genui",
                               "delivery": "candidate", "members": ["package.json"]}]
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_INVENTORY_DUPLICATE"):
            delivery.check_classification(self.root, policy)

    def test_a_product_published_elsewhere_needs_no_source_folder(self):
        (self.root / "app/extensions").mkdir(parents=True)
        (self.root / "app/plugin-examples").mkdir(parents=True)
        policy = {"products": [{"id": "own", "directory": "app/extensions/own", "publishedFrom": {}}],
                  "authorRecipes": [], "withdrawn": []}
        delivery.check_classification(self.root, policy)
        (self.root / "app/extensions/own").mkdir()
        delivery.check_classification(self.root, policy)
        del policy["products"][0]["publishedFrom"]
        (self.root / "app/extensions/own").rmdir()
        with self.assertRaisesRegex(delivery.DeliveryError, "DELIVERY_INVENTORY_DRIFT"):
            delivery.check_classification(self.root, policy)

    def test_license_failure_and_held_state_never_create_an_archive(self):
        for state, blockers in [("blocked", [{"code": "DELIVERY_LICENSE_INCOMPLETE"}]), ("held", [])]:
            target = self.output / state
            target.mkdir()
            product = {**self.product, "delivery": state, "blockers": blockers,
                       "directory": "fixture", "sourceDigest": "fixture", "members": [], "compatibilityGaps": []}
            report = {"products": [product], "hostInputs": []}
            args = argparse.Namespace(command="prepare", ids=None, amble_version="0.1.8-test", foundation_version="0.11.2")
            with patch.object(delivery, "audit", return_value=(report, {"sample": self.contents})), \
                    patch.object(delivery, "propose"), \
                    patch.object(delivery, "write_json"), \
                    patch.object(delivery, "create_zip") as create_zip, \
                    patch("builtins.print"):
                self.assertEqual(delivery.run(args, target), 2)
                create_zip.assert_not_called()

    def test_built_files_that_load_remote_code_are_named(self):
        contents = {
            "web/a.js": b'await import("https://example.invalid/x.js")',
            "web/b.mjs": b'export * from "http://example.invalid/x.js"',
            "web/c.js": b'importScripts(\'https://example.invalid/x.js\')',
            "web/d.js": b'import("./local.js"); fetch("https://example.invalid/data"); const u = "https://example.invalid"',
        }
        self.assertEqual(delivery.remote_imports(contents, list(contents)), ["web/a.js", "web/b.mjs", "web/c.js"])

    def test_repository_inventory_classifies_every_package_directory(self):
        policy = json.loads((delivery.HERE / "inventory.json").read_text(encoding="utf-8"))
        delivery.check_classification(delivery.ROOT, policy)
        products = {product["id"]: product for product in policy["products"]}
        for package_id in ("github-panel", "vscodium-ide"):
            self.assertEqual(products[package_id]["delivery"], "candidate")
            self.assertEqual(products[package_id]["directory"], f"app/extensions/{package_id}")


if __name__ == "__main__":
    unittest.main()
