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


def prepare(root, output, version):
    require(not output.exists(), "Use a new output directory.")
    policy = read_json(root / "scripts/built-extension-delivery/inventory.json")
    target = {"ambleVersion": version,
              "foundationVersion": read_json(root / "app/packages/server/package.json")["version"]}
    report, snapshots = delivery.audit(root, policy, target)
    catalog = read_json(root / CATALOG)
    require({p["id"]: p["version"] for p in catalog} ==
            {p["id"]: p["version"] for p in report["products"]}, "Catalog/package inventory differs.")
    withheld = withheld_ids(policy, catalog)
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
    inputs = {"target": target, "hostInputs": report["hostInputs"], "noticeInputs": report["noticeInputs"],
              "products": [{"id": p["id"], "directory": p["directory"], "sourceDigest": p["sourceDigest"],
                            "members": p["members"]} for p in report["products"]]}
    delivery.write_json(output / "release-inputs.json", inputs)
    plan = {"schemaVersion": 1, "releaseVersion": version, "target": target,
            "inputSha256": delivery.digest(delivery.canonical(inputs)),
            "products": report["products"], "archives": archives}
    delivery.write_json(output / "release-plan.json", plan)
    print(json.dumps({"prepared": len(archives), "required": len(catalog) - len(withheld),
                      "held": [p["id"] for p in report["products"] if p["blockers"]],
                      "withheld": sorted(withheld)}))
    return plan


def check(root, prepared, acceptance_path, version):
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
    require({p["id"]: p["version"] for p in catalog} ==
            {p["id"]: p["version"] for p in report["products"]}, "Catalog inventory changed.")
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
        accepted = acceptance["products"][product["id"]]
        require(accepted.get("sha256") == archive["sha256"], "Acceptance has stale archive bytes.")
        for name in CHECKS:
            evidence = accepted.get("checks", {}).get(name)
            require(isinstance(evidence, list) and len(evidence) > 0,
                    product["id"] + " lacks " + name + " evidence.")
            for item in evidence:
                require(delivery.digest(delivery.read_safe(root, item["path"])) == item["sha256"],
                        "Acceptance evidence changed: " + item["path"])
    return plan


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
        "const range=r.paseo??'<0.8.0';"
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

    Nothing is rebuilt. The set must be exactly the one the catalog ships, every archive must match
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
    shipped = {p["id"]: p["version"] for p in catalog if p["id"] not in withheld}
    carried = manifest.get("extensions", [])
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["prepare", "check", "stage", "carry", "verify-staged", "verify-public"])
    parser.add_argument("--prepared", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--version", required=True)
    parser.add_argument("--from-version", help="carry: the earlier release whose downloads are re-attached")
    parser.add_argument("--acceptance", type=Path,
                        default=delivery.ROOT / "release/built-extension-acceptance.json")
    parser.add_argument("--prerelease", action="store_true", help="verify-public: the release is a pre-release")
    args = parser.parse_args()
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
    except (delivery.DeliveryError, OSError, ValueError, KeyError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
