"""Inventory and prepare reviewed local Amble source ZIPs; never install or execute plugins."""

import argparse
from datetime import datetime, timezone
import difflib
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import time
import uuid
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DEFAULT_OUTPUT = ROOT / "output/built-extension-delivery-20261018"
MAX_MEMBER = 20 * 1024 * 1024
MAX_TOTAL = 50 * 1024 * 1024
# A product with a built interface may ship larger files, compressed. LARGE_ARCHIVE is what the
# installer accepts to download for it; every other archive stays within MAX_TOTAL.
LARGE_MEMBER = 40 * 1024 * 1024
LARGE_TOTAL = 200 * 1024 * 1024
LARGE_ARCHIVE = 150 * 1024 * 1024
MAX_ENTRIES = 4000
STAMP = (2026, 10, 18, 0, 0, 0)
IGNORED_DIRS = {"node_modules", ".git", "dist", "build", "output", "__pycache__"}
HOST_INPUTS = [
    "app/package.json", "app/packages/app/package.json", "app/packages/server/package.json",
    "app/packages/plugin/package.json", "app/packages/protocol/package.json",
    "app/packages/client/package.json", "app/packages/protocol/src/plugin-requirements.ts",
    "app/packages/protocol/src/client-capabilities.ts", "app/packages/client/src/daemon-client.ts",
    "app/packages/plugin/src/sdk-names.ts",
    "app/packages/server/src/server/plugins/plugin-sdk-specifiers.ts",
    "app/packages/server/src/server/plugins/compiler.ts",
    "app/packages/server/src/server/plugins/compiler-build.ts",
    "app/packages/server/src/server/plugins/compiler-esbuild.ts",
    "app/packages/server/src/server/plugins/manifest.ts",
    "app/packages/server/src/server/plugins/runtime.ts", "app/packages/server/src/server/session.ts",
    "app/packages/app/src/plugins/registry.ts", "app/packages/app/src/plugins/evaluate.ts",
]
TOOL_INPUTS = ["delivery.py", "metadata.mjs", "inventory.json", "test_delivery.py", "README.md"]


class DeliveryError(ValueError):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def canonical(data):
    return json.dumps(data, sort_keys=True, separators=(",", ":")).encode("utf-8")


def write_json(path, value):
    with path.open("x", encoding="utf-8", newline="\n") as handle:
        json.dump(value, handle, indent=2, ensure_ascii=False)
        handle.write("\n")


def safe_name(name):
    parts = PurePosixPath(name).parts
    if (not name or "\\" in name or ":" in name or any(ord(c) < 32 for c in name)
            or name.startswith("/") or not parts or any(p in {".", ".."} for p in parts)
            or str(PurePosixPath(name)) != name or name.endswith("/")
            or any(p != p.rstrip(" .") or re.fullmatch(r"(?i:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?", p)
                   or any(c in p for c in '*?<>|') for p in parts)):
        raise DeliveryError("DELIVERY_PATH_INVALID: " + name)
    return name


def read_safe(root, name, limit=None):
    safe_name(name)
    target = root / name
    for component in [root, *target.relative_to(root).parents, target]:
        component = component if component.is_absolute() else root / component
        if component.is_symlink() or (hasattr(component, "is_junction") and component.is_junction()):
            raise DeliveryError("DELIVERY_LINK_DENIED: " + name)
    if not target.resolve().is_relative_to(root.resolve()) or not target.is_file():
        raise DeliveryError("DELIVERY_SOURCE_MISSING: " + name)
    before = target.stat()
    if before.st_size > (MAX_MEMBER if limit is None else limit):
        raise DeliveryError("DELIVERY_MEMBER_OVERSIZED: " + name)
    content = target.read_bytes()
    after = target.stat()
    if (before.st_size, before.st_mtime_ns, before.st_ino) != (after.st_size, after.st_mtime_ns, after.st_ino):
        raise DeliveryError("DELIVERY_SOURCE_CHANGED: " + name)
    return content


def limits(record):
    """Member, expanded total and compression for a product or receipt."""
    if record.get("compression") != "deflate":
        return MAX_MEMBER, MAX_TOTAL, ZIP_STORED
    return LARGE_MEMBER, LARGE_TOTAL, ZIP_DEFLATED


def archive_limit(record):
    return LARGE_ARCHIVE if record.get("compression") == "deflate" else MAX_TOTAL


def built_names(directory, folder):
    """Files of a generated folder, as its build manifest lists them; empty when not built."""
    manifest = safe_name(folder) + "/manifest.json"
    if not (directory / manifest).is_file():
        return []
    listed = json.loads(read_safe(directory, manifest))["files"]
    for name, expected in listed.items():
        content = read_safe(directory, folder + "/" + name, LARGE_MEMBER)
        if len(content) != expected["bytes"] or digest(content) != expected["sha256"]:
            raise DeliveryError("DELIVERY_GENERATED_CHANGED: " + folder + "/" + name)
    return [manifest, *(folder + "/" + name for name in listed)]


REMOTE_IMPORT = re.compile(rb"""(?:\bimport\s*\(\s*|\bfrom\s*|\bimportScripts\s*\(\s*)["'`]https?://""")


def remote_imports(contents, names):
    """Built files that load code from a server. The plugin import scan does not read built files."""
    return [name for name in names
            if name.endswith((".js", ".mjs", ".html")) and REMOTE_IMPORT.search(contents[name])]


def capture(root, names, record=None):
    member_limit, total_limit, _ = limits(record or {})
    member_limit = MAX_MEMBER if record is None else member_limit
    if len({name.casefold() for name in names}) != len(names):
        raise DeliveryError("DELIVERY_DUPLICATE_MEMBER")
    contents = {safe_name(name): read_safe(root, name, member_limit) for name in sorted(names)}
    if len(contents) > MAX_ENTRIES or sum(map(len, contents.values())) > total_limit:
        raise DeliveryError("DELIVERY_PACKAGE_OVERSIZED")
    return contents


def member_manifest(contents):
    return [{"path": name, "bytes": len(data), "sha256": digest(data)} for name, data in contents.items()]


def inspect_zip(archive, receipt):
    expected = receipt["members"]
    member_limit, total_limit, compression = limits(receipt)
    names = [safe_name(member["path"]) for member in expected]
    if len(set(name.casefold() for name in names)) != len(names):
        raise DeliveryError("DELIVERY_DUPLICATE_MEMBER")
    if len(expected) > MAX_ENTRIES or sum(member["bytes"] for member in expected) > total_limit:
        raise DeliveryError("DELIVERY_PACKAGE_OVERSIZED")
    if archive.stat().st_size > archive_limit(receipt):
        raise DeliveryError("DELIVERY_PACKAGE_OVERSIZED")
    if digest(archive.read_bytes()) != receipt["sha256"]:
        raise DeliveryError("DELIVERY_ARCHIVE_TAMPERED")
    with ZipFile(archive) as bundle:
        infos = bundle.infolist()
        if [info.filename for info in infos] != names or bundle.comment:
            raise DeliveryError("DELIVERY_ARCHIVE_MEMBERS_CHANGED")
        for info, member in zip(infos, expected):
            if (info.file_size != member["bytes"] or info.file_size > member_limit
                    or info.compress_type != compression or info.date_time != STAMP or info.create_system != 3
                    or info.external_attr >> 16 != 0o100644 or info.extra or info.comment
                    or info.flag_bits & 1):
                raise DeliveryError("DELIVERY_ARCHIVE_METADATA_CHANGED")
            if digest(bundle.read(info)) != member["sha256"]:
                raise DeliveryError("DELIVERY_MEMBER_TAMPERED: " + info.filename)
    return {"result": "PASS", "sha256": receipt["sha256"], "members": len(expected)}


def zip_bytes(product_id, contents, compression=ZIP_STORED):
    buffer = BytesIO()
    with ZipFile(buffer, "w", compression=compression) as bundle:
        for relative, data in sorted(contents.items()):
            info = ZipInfo(product_id + "/" + relative, date_time=STAMP)
            info.create_system = 3
            info.compress_type = compression
            info.external_attr = 0o100644 << 16
            bundle.writestr(info, data)
    return buffer.getvalue()


def create_zip(output, product, contents):
    safe_name(product["id"])
    safe_name(product["version"])
    name = f"{product['id']}-{product['version']}.zip"
    archive = output / name
    compression = limits(product)[2]
    serialized = zip_bytes(product["id"], contents, compression)
    if len(serialized) > archive_limit(product):
        raise DeliveryError("DELIVERY_PACKAGE_OVERSIZED")
    if serialized != zip_bytes(product["id"], contents, compression):
        raise DeliveryError("DELIVERY_ARCHIVE_NONDETERMINISTIC")
    with archive.open("xb") as handle:
        handle.write(serialized)
    receipt = {
        "id": product["id"], "version": product["version"], "archive": name,
        "status": "LOCAL_SOURCE_CANDIDATE", "installReady": False, "published": False,
        "compatibilityGaps": product.get("compatibilityGaps", []),
        "distributionGaps": product.get("distributionGaps", []),
        "sha256": digest(archive.read_bytes()),
        **({"compression": "deflate"} if compression == ZIP_DEFLATED else {}),
        "determinism": "Two serializations of the same snapshot are byte-identical; "
                       + ("ZIP_DEFLATED" if compression == ZIP_DEFLATED else "ZIP_STORED")
                       + ", fixed date/mode/order.",
        "members": [{**member, "path": product["id"] + "/" + member["path"]}
                    for member in member_manifest(contents)],
    }
    inspect_zip(archive, receipt)
    write_json(output / (name + ".receipt.json"), receipt)
    with (output / (name + ".sha256")).open("x", encoding="ascii", newline="\n") as handle:
        handle.write(receipt["sha256"] + "  " + name + "\n")
    return receipt


def check_classification(root, policy):
    # A product released from its own repository is verified as a published archive (release.py).
    # Its earlier folder here may stay for now or be removed.
    for product in policy["products"]:
        if product["id"] == "research-perspective" and (product["delivery"] != "held" or product["members"]):
            raise DeliveryError("DELIVERY_HELD_POLICY_CHANGED")
    absent = {product["directory"] for product in policy["products"]
              if "publishedFrom" in product and not (root / product["directory"]).is_dir()}
    expected = {product["directory"] for product in policy["products"]} - absent
    expected.update(policy["authorRecipes"])
    non_shipped = set(policy.get("nonShippedExamples", []))
    expected.update(non_shipped)
    prepared_elsewhere = set(policy.get("preparedElsewhere", []))
    expected.update(prepared_elsewhere)
    # Compiled into the app by the server build: never packaged or offered as a download.
    shipped = set(policy.get("shippedWithApp", []))
    expected.update(shipped)
    withdrawn = {item["directory"] for item in policy["withdrawn"]
                 if (root / item["directory"]).is_dir()}
    expected.update(withdrawn)
    actual = set()
    for parent in ("app/extensions", "app/plugin-examples"):
        base = root / parent
        if not base.is_dir():
            continue
        for directory in base.iterdir():
            if directory.is_dir():
                actual.add(parent + "/" + directory.name)
    if expected != actual:
        raise DeliveryError("DELIVERY_INVENTORY_DRIFT: " + json.dumps({
            "unclassified": sorted(actual - expected), "missing": sorted(expected - actual)}))
    ids = [product["id"] for product in policy["products"]]
    if len(set(ids)) != len(ids) or len(expected) != len(policy["products"]) - len(absent) + len(policy["authorRecipes"]) + len(non_shipped) + len(prepared_elsewhere) + len(shipped) + len(withdrawn):
        raise DeliveryError("DELIVERY_INVENTORY_DUPLICATE")


def source_names(root):
    """Identify unlisted runtime files without traversing dependency/output directories."""
    result = []
    for parent, dirs, files in os.walk(root, followlinks=False):
        dirs[:] = sorted(name for name in dirs if name not in IGNORED_DIRS)
        for name in sorted(files):
            relative = (Path(parent) / name).relative_to(root).as_posix()
            if (relative.startswith(("client/", "server/", "shared/", "index.client.", "index.server."))
                    and not re.search(r"(?:^|/)(?:screenshots|__screenshots__|evidence)/|\.(?:test|spec)\.|/live-smoke\.", relative)):
                result.append(relative)
    return result


def audit(root, policy, target):
    check_classification(root, policy)
    host_contents = capture(root, HOST_INPUTS)
    products = []
    snapshots = {}
    bundled = {}
    notice_inputs = {}
    for product in policy["products"]:
        if "publishedFrom" in product:
            continue
        if not re.fullmatch(r"[a-z][a-z0-9-]*", product["id"]):
            raise DeliveryError("DELIVERY_IDENTITY_INVALID")
        safe_name(product["version"])
        directory = root / safe_name(product["directory"])
        # Held artifacts have no source members, and their embedded WASM is never read.
        names = product["members"] or product["inspectionOnly"]
        # Built by the release from pinned sources, so never tracked. Present only after that step.
        generated = product.get("generatedMembers", []) if product["members"] else []
        built = [name for name in generated if (directory / safe_name(name)).is_file()]
        folders = product.get("generatedFolders", []) if product["members"] else []
        folder_files = {folder: built_names(directory, folder) for folder in folders}
        inside = [name for listed in folder_files.values() for name in listed]
        contents = capture(directory, [*names, *built, *inside], product)
        metadata = json.loads(contents["package.json"])
        manifest_name = "amble-plugin.json" if "amble-plugin.json" in contents else "paseo-plugin.json"
        manifest = json.loads(contents[manifest_name])
        if manifest["id"] != product["id"] or metadata["version"] != product["version"]:
            raise DeliveryError("DELIVERY_IDENTITY_DRIFT: " + product["id"])
        blockers = list(product["blockers"])
        missing = [name for name in generated if name not in built]
        missing += [folder for folder, listed in folder_files.items() if not listed]
        if missing:
            blockers.append({"code": "DELIVERY_GENERATED_MISSING", "files": missing})
        if metadata.get("license") != product["expectedLicense"]:
            blockers.append({"code": "DELIVERY_LICENSE_METADATA_DRIFT"})
        if manifest.get("build"):
            blockers.append({"code": "DELIVERY_PREPARATION_UNQUALIFIED", "reason": "Manifest declares preparation commands."})
        if product["members"]:
            extra = sorted(set(source_names(directory)) - set(product["members"]) - set(generated))
            if extra:
                blockers.append({"code": "DELIVERY_SOURCE_UNCLASSIFIED", "files": extra})
            for field in ("dependencies", "optionalDependencies"):
                if metadata.get(field):
                    blockers.append({"code": "DELIVERY_DEPENDENCY_UNQUALIFIED", "field": field})
            for legal in product["requiredNotices"]:
                if legal not in contents:
                    blockers.append({"code": "DELIVERY_LICENSE_INCOMPLETE", "file": legal})
        for media in [manifest.get("icon"), *manifest.get("media", [])]:
            if media and not media.startswith("https://") and media not in contents:
                blockers.append({"code": "DELIVERY_MEDIA_MISSING", "file": media})
        for name, owner_source in product.get("noticeBindings", {}).items():
            owner_bytes = read_safe(root, owner_source)
            notice_inputs[owner_source] = owner_bytes
            if contents.get(name) != owner_bytes:
                blockers.append({"code": "DELIVERY_LICENSE_BINDING_DRIFT", "file": name, "owner": owner_source})
        # A reviewed vendored runtime ships unmodified third-party bytes the import scan cannot read
        # (minified bundles, WebAssembly loaders). Each is pinned by SHA-256: any change re-blocks.
        for reviewed in product.get("reviewedRuntime", []):
            name = reviewed["file"]
            if name not in contents:
                blockers.append({"code": "DELIVERY_REVIEWED_RUNTIME_MISSING", "file": name})
            elif hashlib.sha256(contents[name]).hexdigest() != reviewed["sha256"]:
                blockers.append({"code": "DELIVERY_REVIEWED_RUNTIME_DRIFT", "file": name})
        for name in remote_imports(contents, inside):
            blockers.append({"code": "DELIVERY_REMOTE_IMPORT", "file": name})
        bundled[product["id"]] = inside
        snapshots[product["id"]] = contents
        products.append({**product, "requirements": manifest.get("requirements", {}),
                         "members": member_manifest(contents), "blockers": blockers,
                         "distributionGaps": [{"code": "DELIVERY_DISTRIBUTED_EULA_REQUIRED", "file": name}
                                              for name, data in contents.items() if name.endswith("EULA.md")
                                              and (b"INTERNAL ANNOTATION" in data or re.search(rb"^Status:", data, re.MULTILINE))],
                         "packageLicense": metadata.get("license"),
                         "sourceDigest": digest(canonical(member_manifest(contents)))})
    helper_input = {"root": str(root), "target": target, "products": [
        {"id": p["id"], "directory": p["directory"], "requirements": p["requirements"],
         "members": [m["path"] for m in p["members"]] if p["delivery"] != "held" else [],
         # Generated folders are browser bundles the host serves and never compiles.
         "reviewedRuntime": [entry["file"] for entry in p.get("reviewedRuntime", [])] + bundled[p["id"]],
         "reviewedDynamicImports": [entry["file"] for entry in p.get("reviewedDynamicImports", [])]}
        for p in products]}
    result = subprocess.run(["node", str(HERE / "metadata.mjs")], input=json.dumps(helper_input),
                            capture_output=True, text=True, check=False, timeout=30)
    if result.returncode:
        raise DeliveryError("DELIVERY_METADATA_FAILED: " + result.stderr[:1500])
    metadata = json.loads(result.stdout)
    by_id = {p["id"]: p for p in metadata["products"]}
    for product in products:
        product["metadataCheck"] = by_id[product["id"]]
        product["blockers"].extend(product["metadataCheck"]["errors"])
        product["compatibilityGaps"] = []
        if not product["metadataCheck"]["productRangeCompatible"]:
            product["compatibilityGaps"].append("PLUGIN_PRODUCT_INCOMPATIBLE")
        if not product["metadataCheck"]["foundationRangeCompatible"]:
            product["compatibilityGaps"].append("PLUGIN_FOUNDATION_INCOMPATIBLE")
    if host_contents != capture(root, HOST_INPUTS):
        raise DeliveryError("DELIVERY_HOST_INPUT_CHANGED")
    if notice_inputs != capture(root, notice_inputs.keys()):
        raise DeliveryError("DELIVERY_LEGAL_INPUT_CHANGED")
    for product in products:
        if snapshots[product["id"]] != capture(root / product["directory"], snapshots[product["id"]].keys(), product):
            raise DeliveryError("DELIVERY_SOURCE_CHANGED: " + product["id"])
    return {"schemaVersion": 1, "target": target, "products": products,
            "hostInputs": member_manifest(host_contents), "metadataTool": metadata,
            "noticeInputs": member_manifest(notice_inputs),
            "externalOwners": policy["externalOwners"], "authorRecipes": policy["authorRecipes"],
            "retainedPublicArtifacts": policy["retainedPublicArtifacts"],
            "acceptedSourceChanges": policy.get("acceptedSourceChanges"),
            "withdrawn": policy["withdrawn"], "installReady": False, "published": False}, snapshots


def propose(output, report, snapshots):
    """Propose a new identity; leave every original manifest and frozen artifact intact."""
    patch = []
    proposals = []
    for product in report["products"]:
        proposal = product.get("nextSource")
        if not proposal:
            continue
        for name, field, replacement in [
            ("package.json", "version", proposal["version"]),
            ("paseo-plugin.json", "lyre", proposal["lyre"]),
        ]:
            original = snapshots[product["id"]][name].decode("utf-8")
            old_value = json.loads(original)["version"] if field == "version" else product["requirements"]["lyre"]
            old = json.dumps(field) + ": " + json.dumps(old_value)
            new = json.dumps(field) + ": " + json.dumps(replacement)
            if original.count(old) != 1:
                raise DeliveryError("DELIVERY_PROPOSAL_INPUT_CHANGED: " + product["id"])
            changed = original.replace(old, new, 1)
            file = product["directory"] + "/" + name
            patch.extend(difflib.unified_diff(original.splitlines(True), changed.splitlines(True),
                                           fromfile="a/" + file, tofile="b/" + file))
        proposals.append({"id": product["id"], "sourceDigest": product["sourceDigest"],
                          "currentVersion": product["version"], **proposal,
                          "qualification": "PROPOSAL_ONLY; new package/source checks and acceptance required"})
    with (output / "next-source-manifests.patch").open("x", encoding="utf-8", newline="\n") as handle:
        handle.writelines(patch)
    write_json(output / "next-source-proposals.json", proposals)


def run(args, output):
    if args.command == "inspect":
        result = inspect_zip(args.archive, json.loads(args.receipt.read_text(encoding="utf-8")))
        write_json(output / "inspection.json", result)
        return 0
    policy = json.loads((HERE / "inventory.json").read_text(encoding="utf-8"))
    report, snapshots = audit(ROOT, policy, {"ambleVersion": args.amble_version,
                                           "foundationVersion": args.foundation_version})
    archives = []
    if args.command == "prepare":
        selected = args.ids or [product["id"] for product in report["products"]]
        elsewhere = {product["id"] for product in policy["products"] if "publishedFrom" in product}
        if set(selected) & elsewhere:
            raise DeliveryError("DELIVERY_PUBLISHED_ELSEWHERE: " + ", ".join(sorted(set(selected) & elsewhere)))
        if set(selected) - set(snapshots):
            raise DeliveryError("DELIVERY_UNKNOWN_PRODUCT")
        for product in report["products"]:
            if product["id"] not in selected:
                continue
            if product["blockers"] or product["delivery"] != "candidate":
                product["preparation"] = "BLOCKED"
                continue
            # Metadata inspection is read-only; refuse changes during this run.
            current = capture(ROOT / product["directory"], snapshots[product["id"]].keys(), product)
            if current != snapshots[product["id"]]:
                raise DeliveryError("DELIVERY_SOURCE_CHANGED: " + product["id"])
            archives.append(create_zip(output, product, current))
            product["preparation"] = "LOCAL_SOURCE_CANDIDATE"
    report["archives"] = archives
    report["qualification"] = "PENDING_HOST_CHECKS_AND_INSTALLED_ACCEPTANCE"
    propose(output, report, snapshots)
    write_json(output / "inventory.json", report)
    write_json(output / "input-manifest.json", {
        "toolInputs": member_manifest(capture(HERE, TOOL_INPUTS)),
        "hostInputs": report["hostInputs"],
        "noticeInputs": report.get("noticeInputs", []),
        "sourceInputs": [{"id": p["id"], "directory": p["directory"], "sourceDigest": p["sourceDigest"],
                          "members": p["members"]} for p in report["products"]],
    })
    print(json.dumps({"output": str(output), "products": len(report["products"]),
                      "archives": len(archives), "blocked": [p["id"] for p in report["products"] if p["blockers"]],
                      "productRangeExcluded": [p["id"] for p in report["products"] if p["compatibilityGaps"]]}))
    # A completed inventory is useful evidence even when the delivery gate fails.
    return 2 if any(p["blockers"] or p["delivery"] != "candidate" for p in report["products"]) else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["inventory", "prepare", "inspect"])
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--ids", nargs="+")
    parser.add_argument("--amble-version", default="0.1.8-test")
    parser.add_argument("--foundation-version", default="0.11.2")
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--receipt", type=Path)
    args = parser.parse_args()
    output_root = args.output.resolve()
    if (output_root == ROOT or output_root.is_relative_to(ROOT / "app")
            or output_root.is_relative_to(HERE) or HERE.is_relative_to(output_root)):
        parser.error("Output must be separate from source packages and tool inputs.")
    output = output_root / (datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ") + "-" + uuid.uuid4().hex[:8])
    output.mkdir(parents=True, exist_ok=False)
    start = time.perf_counter()
    status = 1
    error = None
    try:
        if args.command == "inspect" and (not args.archive or not args.receipt):
            raise DeliveryError("DELIVERY_INSPECTION_INPUT_MISSING")
        status = run(args, output)
    except (DeliveryError, BadZipFile, OSError, ValueError, KeyError, subprocess.SubprocessError) as problem:
        error = str(problem) if isinstance(problem, DeliveryError) else "DELIVERY_OPERATION_FAILED: " + str(problem)
        print(error, file=sys.stderr)
    finally:
        write_json(output / "attempt.json", {"command": sys.argv, "startedUtc": output.name.split("-")[0],
                   "durationSeconds": round(time.perf_counter() - start, 6), "exitCode": status,
                   "result": "PASS" if status == 0 else "BLOCKED" if status == 2 else "FAIL", "error": error})
    return status


if __name__ == "__main__":
    sys.exit(main())
