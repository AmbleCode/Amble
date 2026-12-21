"""Prepare extension downloads and enforce exact-input acceptance before a Amble release."""

import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import urllib.request
import zipfile

import delivery

CATALOG = "app/packages/app/src/features/plugin-inventory/extensions/built-catalog.json"
REPOSITORY = "AmbleCode/amble-releases"
CHECKS = {"sourceChecks", "installedHost", "viewingClient", "independentReview", "externalRequirements"}


def require(condition, message):
    if not condition:
        raise delivery.DeliveryError("EXTENSION_RELEASE_INVALID: " + message)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def withheld_ids(policy, catalog):
    """Products the owner has deliberately left out of this release's downloads.

    Each entry must name a product that the catalog still shows as held, and carry a reason,
    so a product cannot be dropped silently or while it is presented as available."""
    held = {}
    status = {p["id"]: p.get("status") for p in catalog}
    for item in policy.get("withheldFromRelease", []):
        require(item.get("reason") and item.get("releaseVersion"), "A withheld product needs a reason and a release.")
        require(status.get(item["id"]) == "held", "A withheld product must be shown as held in the catalog: " + item["id"])
        held[item["id"]] = item
    return held


# The installer's own limits (app/packages/server/.../addon-download/install.ts).
MAX_PACKAGE_ENTRIES = 4000
MAX_PACKAGE_EXPANDED = 200 * 1024 * 1024
PERMISSIVE = {"MIT", "Apache-2.0"}


def published_elsewhere(policy, withheld=()):
    """Products released from their own repository: Amble pins the published bytes, not source."""
    return [p for p in policy.get("products", []) if "publishedFrom" in p and p["id"] not in withheld]


def package_limit(product):
    """The packager's archive limit for a product; it is the single 50 MB limit unless it says more."""
    return getattr(delivery, "archive_limit", lambda _: delivery.MAX_TOTAL)(product)


def published_files(root, content, product, target, accepts):
    """Check a published package without running anything in it and return its files."""
    identity = product["id"]
    require(len(content) <= package_limit(product), "Package is too large: " + identity)
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        infos = archive.infolist()
        require(0 < len(infos) <= MAX_PACKAGE_ENTRIES and not archive.comment, "Package members: " + identity)
        require(sum(info.file_size for info in infos) <= MAX_PACKAGE_EXPANDED, "Package is too large: " + identity)
        files = {}
        for info in infos:
            require(info.filename.startswith(identity + "/"), "Member outside the package folder: " + identity)
            name = delivery.safe_name(info.filename[len(identity) + 1:])
            require(info.external_attr >> 16 == 0o100644 and not info.flag_bits & 1 and
                    info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED),
                    "Unexpected member type: " + info.filename)
            require(name.casefold() not in {other.casefold() for other in files}, "Duplicate member: " + name)
            files[name] = archive.read(info)
    manifest_name = "amble-plugin.json" if "amble-plugin.json" in files else "paseo-plugin.json"
    require(manifest_name in files and "package.json" in files, "Package manifest is missing: " + identity)
    manifest = json.loads(files[manifest_name])
    metadata = json.loads(files["package.json"])
    require(manifest.get("id") == identity and metadata.get("version") == product["version"],
            "Package identity differs: " + identity)
    require(metadata.get("license") == product["expectedLicense"] and metadata["license"] in PERMISSIVE,
            "Package licence differs or is not permissive: " + identity)
    require(not manifest.get("build") and not metadata.get("dependencies") and
            not metadata.get("optionalDependencies"), "Package needs preparation on the host: " + identity)
    for name in product["requiredNotices"]:
        require(files.get(name), "Required notice is missing: " + identity + "/" + name)
    for reviewed in product.get("reviewedRuntime", []):
        require(hashlib.sha256(files.get(reviewed["file"], b"")).hexdigest() == reviewed["sha256"],
                "Reviewed runtime differs: " + identity + "/" + reviewed["file"])
    require(not any(name.endswith("EULA.md") and (b"INTERNAL ANNOTATION" in data or
                    data.startswith(b"Status:") or b"\nStatus:" in data) for name, data in files.items()),
            "Package carries a draft EULA: " + identity)
    require(accepts(root, manifest.get("requirements", {}), target),
            "Package does not accept this release: " + identity)
    return files


def pinned_url(root, product, name):
    """An add-on that releases itself keeps its archive in its own repository, tagged v<version>."""
    listing = root / "release/addon-repositories.json"
    addon = read_json(listing)["addons"].get(product["id"], {}) if listing.is_file() else {}
    if addon.get("releasesItself"):
        tag = delivery.safe_name("v" + product["version"])
        return f"https://github.com/{addon['repository']}/releases/download/{tag}/{name}"
    tag = delivery.safe_name(product["publishedFrom"]["tag"])
    return f"https://github.com/{REPOSITORY}/releases/download/{tag}/{name}"


def pinned_package(root, product, target, fetch, accepts):
    """The exact published bytes a product is pinned to, or a refusal."""
    pin = product["publishedFrom"]
    require(not product["blockers"] and product["delivery"] == "candidate", "Pinned product is held: " + product["id"])
    name = delivery.safe_name(f"{product['id']}-{product['version']}.zip")
    content = fetch(pinned_url(root, product, name))
    require(len(content) == pin["bytes"] and hashlib.sha256(content).hexdigest() == pin["sha256"],
            "Published package differs from its pin: " + name)
    published_files(root, content, product, target, accepts)
    return name, content


def catalogued(catalog, products):
    require({p["id"]: p["version"] for p in catalog} == {p["id"]: p["version"] for p in products},
            "Catalog/package inventory differs.")


def prepare(root, output, version, fetch=None, accepts=None):
    require(not output.exists(), "Use a new output directory.")
    policy = read_json(root / "scripts/built-extension-delivery/inventory.json")
    target = {"ambleVersion": version,
              "foundationVersion": read_json(root / "app/packages/server/package.json")["version"]}
    report, snapshots = delivery.audit(root, policy, target)
    catalog = read_json(root / CATALOG)
    withheld = withheld_ids(policy, catalog)
    external = published_elsewhere(policy)
    catalogued(catalog, report["products"] + external)
    output.mkdir(parents=True)
    packages = output / "packages"
    packages.mkdir()
    archives = []
    for product in report["products"]:
        if product["id"] in withheld or product["blockers"] or product["delivery"] != "candidate":
            continue
        current = delivery.capture(root / product["directory"], snapshots[product["id"]].keys(), product)
        require(current == snapshots[product["id"]], "Package changed during preparation.")
        archives.append(delivery.create_zip(packages, product, current))
    for product in published_elsewhere(policy, withheld):
        name, content = pinned_package(root, product, target, fetch or download, accepts or host_accepts)
        (packages / name).write_bytes(content)
        archives.append({"id": product["id"], "version": product["version"], "archive": name,
                         "sha256": product["publishedFrom"]["sha256"]})
    inputs = {"target": target, "hostInputs": report["hostInputs"], "noticeInputs": report["noticeInputs"],
              "products": [{"id": p["id"], "directory": p["directory"], "sourceDigest": p["sourceDigest"],
                            "members": p["members"]} for p in report["products"]],
              "published": external}
    delivery.write_json(output / "release-inputs.json", inputs)
    plan = {"schemaVersion": 1, "releaseVersion": version, "target": target,
            "inputSha256": delivery.digest(delivery.canonical(inputs)),
            "products": report["products"], "published": external, "archives": archives}
    delivery.write_json(output / "release-plan.json", plan)
    print(json.dumps({"prepared": len(archives), "required": len(catalog) - len(withheld),
                      "held": [p["id"] for p in report["products"] if p["blockers"]],
                      "withheld": sorted(withheld)}))
    return plan


def check(root, prepared, acceptance_path, version, accepts=None):
    plan = read_json(prepared / "release-plan.json")
    inputs = read_json(prepared / "release-inputs.json")
    require(plan["releaseVersion"] == version, "Release version differs.")
    require(plan["target"] == inputs["target"] and plan["target"]["ambleVersion"] == version and
            plan["target"]["foundationVersion"] == read_json(root / "app/packages/server/package.json")["version"],
            "Qualification target differs from the current release.")
    require(plan["inputSha256"] == delivery.digest(delivery.canonical(inputs)), "Input receipt changed.")
    # Re-audit policy, compatibility and source; private preparation is never acceptance.
    policy = read_json(root / "scripts/built-extension-delivery/inventory.json")
    report, _ = delivery.audit(root, policy, plan["target"])
    require(report["products"] == plan["products"], "Package or delivery policy changed.")
    require(report["hostInputs"] == inputs["hostInputs"] and
            report["noticeInputs"] == inputs["noticeInputs"], "Host or notice inputs changed.")
    catalog = read_json(root / CATALOG)
    external = published_elsewhere(policy)
    require(external == plan.get("published", []) and external == inputs.get("published", []),
            "Published package pins changed.")
    require({p["id"]: p["version"] for p in catalog} ==
            {p["id"]: p["version"] for p in report["products"] + external}, "Catalog inventory changed.")
    withheld = withheld_ids(policy, catalog)
    blocked = [p["id"] for p in report["products"] if p["id"] not in withheld and (
        p["blockers"] or p["compatibilityGaps"] or p["distributionGaps"] or p["delivery"] != "candidate")]
    require(not blocked, "Downloads still held or incompatible: " + ", ".join(blocked))
    archives = {a["id"]: a for a in plan["archives"]}
    shipped = {p["id"] for p in catalog} - set(withheld)
    require(len(archives) == len(plan["archives"]) == len(shipped) and
            set(archives) == shipped, "Missing or duplicate extension downloads.")
    require(acceptance_path.is_file(), "Exact package installed/client/review acceptance is missing.")
    acceptance = read_json(acceptance_path)
    require(acceptance.get("schemaVersion") == 1 and acceptance.get("releaseVersion") == version and
            acceptance.get("inputSha256") == plan["inputSha256"], "Acceptance has stale inputs.")
    require(set(acceptance.get("products", {})) == set(archives), "Acceptance omits a product.")
    for product in plan["products"]:
        if product["id"] in withheld:
            continue
        archive = archives[product["id"]]
        require(archive["archive"] == product["id"] + "-" + product["version"] + ".zip",
                "Archive filename differs from product identity.")
        require(archive["version"] == product["version"], "Archive version differs.")
        require(archive["members"] == [{**m, "path": product["id"] + "/" + m["path"]}
                                       for m in product["members"]], "Archive source receipt differs.")
        delivery.inspect_zip(prepared / "packages" / delivery.safe_name(archive["archive"]), archive)
        require_accepted(root, acceptance, product["id"], archive["sha256"])
    for product in external:
        if product["id"] in withheld:
            continue
        archive = archives[product["id"]]
        pin = product["publishedFrom"]
        require(archive["archive"] == product["id"] + "-" + product["version"] + ".zip" and
                archive["version"] == product["version"] and archive["sha256"] == pin["sha256"],
                "Archive differs from its pin: " + product["id"])
        content = delivery.read_safe(prepared / "packages", archive["archive"], package_limit(product))
        require(hashlib.sha256(content).hexdigest() == pin["sha256"], "Published package differs from its pin.")
        published_files(root, content, product, plan["target"], accepts or host_accepts)
        require_accepted(root, acceptance, product["id"], pin["sha256"])
    return plan


def require_accepted(root, acceptance, identity, sha256):
    accepted = acceptance["products"][identity]
    require(accepted.get("sha256") == sha256, "Acceptance has stale archive bytes.")
    for name in CHECKS:
        evidence = accepted.get("checks", {}).get(name)
        require(isinstance(evidence, list) and len(evidence) > 0, identity + " lacks " + name + " evidence.")
        for item in evidence:
            require(delivery.digest(delivery.read_safe(root, item["path"])) == item["sha256"],
                    "Acceptance evidence changed: " + item["path"])


def public_files(plan, prepared, version):
    files = {}
    assets = []
    for archive in plan["archives"]:
        name = delivery.safe_name(archive["archive"])
        files[name] = (prepared / "packages" / name).read_bytes()
        assets.append({"id": archive["id"], "version": archive["version"], "name": name,
                       "sha256": archive["sha256"], "bytes": len(files[name]),
                       "url": f"https://github.com/{REPOSITORY}/releases/download/v{version}/{name}"})
    return described(files, assets, version)


def described(files, assets, version):
    files["amble-extensions.json"] = (json.dumps({
        "schemaVersion": 1, "releaseVersion": version, "extensions": assets}, indent=2) + "\n").encode()
    files["SHA256SUMS-extensions.txt"] = "".join(
        f"{a['sha256']}  {a['name']}\n" for a in assets).encode("ascii")
    files["INSTALL-extensions.txt"] = (
        "Amble extensions\n\nVerify the ZIP with SHA256SUMS-extensions.txt, then extract it into a permanent folder "
        "on the host computer. In Amble, open Settings > Plugins, install the extracted folder, review the "
        "code and explicitly enable it. Follow the package README for requirements and setup.\n\n"
        "Downloading does not install or enable a plugin. Native store apps do not execute downloaded plugins. "
        "VSCodium retains its official download and installation controls in Extensions.\n").encode()
    return files


def stage(root, prepared, acceptance, output, version):
    plan = check(root, prepared, acceptance, version)
    require(not output.exists(), "Use a new public staging directory.")
    files = public_files(plan, prepared, version)
    output.mkdir(parents=True)
    for name, content in files.items():
        (output / name).write_bytes(content)
    return sorted(files)


def verify_staged(root, prepared, acceptance, output, version):
    plan = check(root, prepared, acceptance, version)
    files = public_files(plan, prepared, version)
    require({p.name for p in output.iterdir()} == set(files), "Unexpected public extension files.")
    archives = {archive["archive"]: delivery.archive_limit(archive) for archive in plan["archives"]}
    # A pinned add-on's receipt has no compression field; its limit comes from the product.
    archives.update({f"{p['id']}-{p['version']}.zip": package_limit(p) for p in plan.get("published", [])})
    for name, content in files.items():
        # A finished archive is a whole package, so the package limit applies rather than the per-file one.
        limit = archives.get(name, delivery.MAX_MEMBER)
        require(delivery.read_safe(output, name, limit) == content, "Public staged bytes changed: " + name)


def download(url):
    with urllib.request.urlopen(url, timeout=30) as response:
        content = response.read(delivery.LARGE_ARCHIVE + 1)
        require(len(content) <= delivery.LARGE_ARCHIVE, "Published asset exceeds size limit.")
        return content


def host_accepts(root, requirements, target):
    """The same range rules the packaging audit applies to source (metadata.mjs)."""
    script = (
        "const{createRequire}=require('module');const semver=createRequire(process.argv[1])('semver');"
        "const[r,t]=JSON.parse(process.argv[2]);const f=semver.parse(t.foundationVersion);"
        "const range=r.amble??r.paseo??'<0.8.0';"
        "const ok=(!r.lyre||semver.satisfies(t.ambleVersion,r.lyre))&&!!f&&"
        "(semver.satisfies(f,range)||semver.satisfies(`${f.major}.${f.minor}.${f.patch}`,range));"
        "process.exit(ok?0:3)")
    result = subprocess.run(["node", "-e", script, str(root / "app/package.json"),
                             json.dumps([requirements, target])], capture_output=True, text=True,
                            check=False, timeout=30)
    require(result.returncode in (0, 3), "Compatibility check failed: " + result.stderr[:500])
    return result.returncode == 0


def carry(root, output, version, from_version, fetch=None, accepts=host_accepts):
    """Re-attach the add-on downloads already published with an earlier release, byte for byte.

    Products released from their own repository are taken from their pin instead. Nothing is rebuilt. The set must be exactly the one the catalog ships, every archive must match
    the earlier release's own manifest, and every package must accept this release's host."""
    require(not output.exists(), "Use a new public staging directory.")
    require(from_version != version, "Downloads must come from an earlier release.")
    fetch = fetch or download
    base = f"https://github.com/{REPOSITORY}/releases/download/v{from_version}/"
    release = json.loads(fetch(f"https://api.github.com/repos/{REPOSITORY}/releases/tags/v{from_version}"))
    require(release.get("tag_name") == "v" + from_version and release.get("draft") is False,
            "Earlier release is missing or still a draft.")
    manifest = json.loads(fetch(base + "amble-extensions.json"))
    require(manifest.get("schemaVersion") == 1 and manifest.get("releaseVersion") == from_version,
            "Earlier extension manifest is invalid.")
    catalog = read_json(root / CATALOG)
    policy = read_json(root / "scripts/built-extension-delivery/inventory.json")
    withheld = withheld_ids(policy, catalog)
    external = published_elsewhere(policy, withheld)
    pinned = {p["id"] for p in external}
    shipped = {p["id"]: p["version"] for p in catalog if p["id"] not in withheld and p["id"] not in pinned}
    require(all(p["version"] == {c["id"]: c["version"] for c in catalog}.get(p["id"]) for p in external),
            "Pinned packages differ from the catalog.")
    carried = [a for a in manifest.get("extensions", []) if a["id"] not in pinned]
    require(len(carried) == len(shipped) and {a["id"]: a["version"] for a in carried} == shipped,
            "Earlier downloads differ from the catalog.")
    target = {"ambleVersion": version,
              "foundationVersion": read_json(root / "app/packages/server/package.json")["version"]}
    files = {}
    assets = []
    for entry in carried:
        name = delivery.safe_name(entry["name"])
        require(name == entry["id"] + "-" + entry["version"] + ".zip", "Archive filename differs from product identity.")
        content = fetch(base + name)
        require(len(content) == entry["bytes"] and hashlib.sha256(content).hexdigest() == entry["sha256"],
                "Earlier download differs from its manifest: " + name)
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            found = [m for m in archive.namelist()
                     if m in (entry["id"] + "/amble-plugin.json", entry["id"] + "/paseo-plugin.json")]
            require(found, "Package manifest is missing: " + name)
            requirements = json.loads(archive.read(sorted(found)[0])).get("requirements", {})
        require(accepts(root, requirements, target), "Earlier download does not accept this release: " + name)
        files[name] = content
        assets.append({**entry, "url": f"https://github.com/{REPOSITORY}/releases/download/v{version}/{name}"})
    for product in external:
        name, content = pinned_package(root, product, target, fetch, accepts)
        files[name] = content
        assets.append({"id": product["id"], "version": product["version"], "name": name,
                       "sha256": product["publishedFrom"]["sha256"], "bytes": len(content),
                       "url": f"https://github.com/{REPOSITORY}/releases/download/v{version}/{name}"})
    files = described(files, assets, version)
    output.mkdir(parents=True)
    for name, content in files.items():
        (output / name).write_bytes(content)
    return sorted(files)


def verify_public(output, version, fetch=None, prerelease=False):
    manifest = read_json(output / "amble-extensions.json")
    require(manifest.get("schemaVersion") == 1 and manifest.get("releaseVersion") == version and
            len(manifest.get("extensions", [])) > 0, "Public extension manifest is missing or empty.")
    require({p.name for p in output.iterdir()} ==
            {a["name"] for a in manifest["extensions"]} |
            {"amble-extensions.json", "SHA256SUMS-extensions.txt", "INSTALL-extensions.txt"},
            "Public verification requires the complete staged extension set.")
    fetch = fetch or download
    release = json.loads(fetch(f"https://api.github.com/repos/{REPOSITORY}/releases/tags/v{version}"))
    require(release.get("tag_name") == "v" + version and release.get("draft") is False,
            "Published release is missing or still a draft.")
    require(release.get("prerelease") is prerelease, "Published release has the wrong pre-release state.")
    published = release.get("assets", [])
    for artifact in output.iterdir():
        require(artifact.is_file() and not artifact.is_symlink(), "Unexpected public staging member.")
        matches = [a for a in published if a["name"] == artifact.name]
        require(len(matches) == 1 and matches[0]["size"] == artifact.stat().st_size,
                "Published asset is missing or has a different size: " + artifact.name)
        url = f"https://github.com/{REPOSITORY}/releases/download/v{version}/{artifact.name}"
        require(hashlib.sha256(fetch(url)).digest() == hashlib.sha256(artifact.read_bytes()).digest(),
                "Published asset bytes differ: " + artifact.name)
    print("All extension downloads verified anonymously against staged bytes.")


def verify_addon(root, identity, archive, extract, any_bytes=False, accepts=None):
    """Check one add-on repository's package before it is copied to the public releases.

    --any-bytes is for a rehearsal in the add-on repository, which has no pin yet."""
    policy = read_json(root / "scripts/built-extension-delivery/inventory.json")
    product = next((p for p in published_elsewhere(policy) if p["id"] == identity), None)
    require(product, "Not released from its own repository: " + identity)
    content = archive.read_bytes()
    if any_bytes:
        with zipfile.ZipFile(io.BytesIO(content)) as bundle:
            product = {**product, "version": json.loads(bundle.read(identity + "/package.json"))["version"]}
    else:
        pin = product["publishedFrom"]
        require(len(content) == pin["bytes"] and hashlib.sha256(content).hexdigest() == pin["sha256"],
                "Package differs from its pin: " + identity)
    target = {"ambleVersion": read_json(root / "app/packages/desktop/package.json")["version"],
              "foundationVersion": read_json(root / "app/packages/server/package.json")["version"]}
    files = published_files(root, content, product, target, accepts or host_accepts)
    require(not extract.exists(), "Use a new extraction directory.")
    for name, data in files.items():
        (extract / name).parent.mkdir(parents=True, exist_ok=True)
        (extract / name).write_bytes(data)
    print(json.dumps({"id": identity, "version": product["version"], "members": len(files),
                      "sha256": hashlib.sha256(content).hexdigest()}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["prepare", "check", "stage", "carry", "verify-staged", "verify-public",
                                            "verify-addon"])
    parser.add_argument("--prepared", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--version")
    parser.add_argument("--id", help="verify-addon: the product")
    parser.add_argument("--archive", type=Path, help="verify-addon: the package to check")
    parser.add_argument("--extract", type=Path, help="verify-addon: where to unpack the checked package")
    parser.add_argument("--any-bytes", action="store_true", help="verify-addon: rehearsal without a pin")
    parser.add_argument("--from-version", help="carry: the earlier release whose downloads are re-attached")
    parser.add_argument("--acceptance", type=Path,
                        default=delivery.ROOT / "release/built-extension-acceptance.json")
    parser.add_argument("--prerelease", action="store_true", help="verify-public: the release is a pre-release")
    args = parser.parse_args()
    if args.command == "verify-addon":
        require(args.id and args.archive and args.extract, "Pass --id, --archive and --extract.")
        verify_addon(delivery.ROOT, args.id, args.archive, args.extract.resolve(), args.any_bytes)
        return
    require(args.version, "Pass --version.")
    delivery.safe_name(args.version)
    require(args.command not in {"check", "stage", "verify-staged"} or args.prepared, "Prepared input is required.")
    require(args.command == "check" or args.output, "Output is required.")
    if args.output:
        output = args.output.resolve()
        require(output != delivery.ROOT and not output.is_relative_to(delivery.ROOT / "app") and
                not output.is_relative_to(delivery.ROOT / "scripts"), "Output must be outside source.")
    if args.command == "carry":
        require(args.from_version, "Name the release to carry downloads from.")
        delivery.safe_name(args.from_version)
        print(json.dumps(carry(delivery.ROOT, output, args.version, args.from_version)))
    elif args.command == "prepare":
        prepare(delivery.ROOT, args.output, args.version)
    elif args.command == "check":
        check(delivery.ROOT, args.prepared, args.acceptance, args.version)
    elif args.command == "stage":
        print(json.dumps(stage(delivery.ROOT, args.prepared, args.acceptance, args.output, args.version)))
    elif args.command == "verify-staged":
        verify_staged(delivery.ROOT, args.prepared, args.acceptance, args.output, args.version)
    else:
        verify_public(args.output, args.version, prerelease=args.prerelease)


if __name__ == "__main__":
    try:
        main()
    except (delivery.DeliveryError, OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
