"""iOS distribution preparation and verification. Never emit credentials or device IDs."""

import base64
import datetime
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import threading

BUNDLE_ID = "net.lyrestudio.lyre"
SHARE_EXTENSION_ID = BUNDLE_ID + ".share-extension"
APP_GROUP = "group." + BUNDLE_ID
# The watch app and its widget share counts through their own group. The iPhone app does not
# join it: an App Group is a container on one device, and these two run on the watch.
WATCH_BUNDLE_IDS = (BUNDLE_ID + ".watchkitapp", BUNDLE_ID + ".watchkitapp.widgets")
WATCH_APP_GROUP = "group." + BUNDLE_ID + ".watchkitapp"
# Read only for a build with AMBLE_WATCH_COMPANION=1; each App ID has its own App Store profile.
WATCH_PROFILE_SECRETS = dict(zip(WATCH_BUNDLE_IDS, (
    "IOS_WATCH_APP_STORE_PROFILE_BASE64", "IOS_WATCH_WIDGETS_APP_STORE_PROFILE_BASE64")))
# The home screen widgets and the reply Live Activity are one app extension embedded in the
# phone app, with its own App ID and App Store profile. Read only for a build with AMBLE_WIDGETS=1.
WIDGETS_BUNDLE_ID = BUNDLE_ID + ".widgets"
WIDGETS_PROFILE_SECRET = "IOS_WIDGETS_APP_STORE_PROFILE_BASE64"
# The share extension is a separate App ID and App Store profile with the App Group.
SHARE_EXTENSION_PROFILE_SECRET = "IOS_SHARE_EXTENSION_APP_STORE_PROFILE_BASE64"
EXTENSION_PROFILE_SECRETS = {
    **WATCH_PROFILE_SECRETS,
    WIDGETS_BUNDLE_ID: WIDGETS_PROFILE_SECRET,
    SHARE_EXTENSION_ID: SHARE_EXTENSION_PROFILE_SECRET,
}
PROFILE_DIRECTORIES = ("Library/Developer/Xcode/UserData/Provisioning Profiles", "Library/MobileDevice/Provisioning Profiles")
PROFILE_LIMIT = 4 * 1024**2
PROFILE_PREFLIGHT_TIMEOUT = 10


def require(condition, message):
    if not condition:
        raise ValueError(message)


def command(*args):
    result = subprocess.run(args, capture_output=True, check=False)
    require(result.returncode == 0, f"{args[0]} signing operation failed.")
    return result.stdout


def distribution_method(distribution):
    require(distribution in ("ad-hoc", "app-store"), "Unsupported iOS distribution method.")
    return "app-store-connect" if distribution == "app-store" else "release-testing"


def validate_profile(profile, team, now=None, distribution="ad-hoc"):
    distribution_method(distribution)
    now = now or datetime.datetime.now(datetime.timezone.utc)
    require(re.fullmatch(r"[A-Z0-9]{10}", team or ""), "Configure APPLE_TEAM_ID.")
    require(profile.get("TeamIdentifier") == [team], "Profile team mismatch.")
    require(re.fullmatch(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}", profile.get("UUID", "")), "Invalid profile UUID.")
    expiry = profile.get("ExpirationDate")
    require(isinstance(expiry, datetime.datetime), "Missing profile expiry.")
    require(expiry.replace(tzinfo=datetime.timezone.utc) > now, "Provisioning profile expired.")
    devices = profile.get("ProvisionedDevices")
    if distribution == "app-store":
        require("ProvisionedDevices" not in profile, "App Store profiles must not contain device registrations.")
    else:
        require(isinstance(devices, list) and len(devices) > 0, "Ad Hoc profile needs registered devices.")
    require(not profile.get("ProvisionsAllDevices"), "Enterprise profiles are not accepted.")
    entitlements = profile.get("Entitlements", {})
    require(entitlements.get("application-identifier") == f"{team}.{BUNDLE_ID}", "Profile app ID mismatch.")
    require(entitlements.get("com.apple.developer.team-identifier") == team, "Profile entitlement team mismatch.")
    require(entitlements.get("get-task-allow") is False, "Use a distribution profile, not development.")
    require(entitlements.get("aps-environment") == "production", "Profile must include production push entitlement.")
    require(entitlements.get("com.apple.developer.applesignin") == ["Default"], "Profile must include Sign in with Apple.")
    require(entitlements.get("com.apple.developer.declared-age-range") is True, "Profile must include Declared Age Range.")
    # app.config.js enables native Wake-on-LAN; Apple must also approve this
    # capability in the distribution profile before an archive is attempted.
    require(entitlements.get("com.apple.developer.networking.multicast") is True, "Profile must include the approved multicast entitlement required by the app.")
    certificates = profile.get("DeveloperCertificates", [])
    require(certificates and all(isinstance(cert, bytes) for cert in certificates), "Missing profile certificate.")
    return {
        "uuid": profile["UUID"],
        "team": team,
        "deviceCount": len(devices or []),
        "distribution": distribution,
        "expires": expiry.isoformat() + "Z",
        "certificates": [hashlib.sha1(cert).hexdigest().upper() for cert in certificates],
    }


def validate_watch_profile(profile, bundle_id, team, certificate, now=None):
    """Checks an App Store profile for an embedded App ID: the watch app, its widget or the
    phone widgets. Messages carry the secret name and App ID only, never profile content."""
    name = EXTENSION_PROFILE_SECRETS[bundle_id]
    now = now or datetime.datetime.now(datetime.timezone.utc)
    entitlements = profile.get("Entitlements", {})
    require(entitlements.get("application-identifier") == f"{team}.{bundle_id}",
            f"{name}: the profile is not for App ID {bundle_id}.")
    require(profile.get("TeamIdentifier") == [team] and entitlements.get("com.apple.developer.team-identifier") == team,
            f"{name}: the profile for {bundle_id} belongs to another team.")
    require(re.fullmatch(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}", profile.get("UUID", "")),
            f"{name}: the profile for {bundle_id} has no valid UUID.")
    expiry = profile.get("ExpirationDate")
    require(isinstance(expiry, datetime.datetime) and expiry.replace(tzinfo=datetime.timezone.utc) > now,
            f"{name}: the profile for {bundle_id} has expired.")
    require("ProvisionedDevices" not in profile and not profile.get("ProvisionsAllDevices")
            and entitlements.get("get-task-allow") is False,
            f"{name}: the profile for {bundle_id} is not an App Store profile.")
    certificates = [hashlib.sha1(cert).hexdigest().upper()
                    for cert in profile.get("DeveloperCertificates", []) if isinstance(cert, bytes)]
    require(certificate in certificates,
            f"{name}: the profile for {bundle_id} does not include the app's distribution certificate.")
    return profile["UUID"]


def export_options(team, uuid, certificate, distribution="ad-hoc", watch_profiles=None, share_extension_profiles=None,
                   widgets_profiles=None):
    distribution_method(distribution)
    profiles = {BUNDLE_ID: uuid}
    # The watch app and its widget are separate App IDs and need their own App Store
    # profiles in the same manual export; the phone profile never covers them.
    for bundle_id, profile_uuid in (watch_profiles or {}).items():
        require(isinstance(bundle_id, str) and bundle_id.startswith(f"{BUNDLE_ID}.watchkitapp"),
                "Watch profile bundle id must be a watch companion of the app.")
        require(re.fullmatch(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}", profile_uuid or ""),
                "Watch profile UUID is invalid.")
        profiles[bundle_id] = profile_uuid
    # The share extension is a second App ID embedded in the phone app; an export
    # without its profile fails with a missing application-groups entitlement.
    for bundle_id, profile_uuid in (share_extension_profiles or {}).items():
        require(bundle_id == f"{BUNDLE_ID}.share-extension",
                "Share extension profile bundle id must be <app>.share-extension.")
        require(re.fullmatch(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}", profile_uuid or ""),
                "Share extension profile UUID is invalid.")
        profiles[bundle_id] = profile_uuid
    # The widgets extension is a third App ID in the same export; the phone profile never covers it.
    for bundle_id, profile_uuid in (widgets_profiles or {}).items():
        require(bundle_id == WIDGETS_BUNDLE_ID, "Widgets profile bundle id must be <app>.widgets.")
        require(re.fullmatch(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}", profile_uuid or ""),
                "Widgets profile UUID is invalid.")
        profiles[bundle_id] = profile_uuid
    return {
        "method": distribution_method(distribution),
        "destination": "export",
        "signingStyle": "manual",
        "teamID": team,
        "signingCertificate": certificate,
        "provisioningProfiles": profiles,
        "manageAppVersionAndBuildNumber": False,
        "stripSwiftSymbols": True,
        "thinning": "<none>",
    }


def build_number(run_number, requested=None):
    require(re.fullmatch(r"[1-9][0-9]{0,7}", run_number or ""), "Invalid workflow run number.")
    # Per-workflow run numbers neither share a sequence nor exceed the retained
    # 18000046 local build / 18000047 reservation. The receiver admits one unused
    # counter for the source; Store and Ad Hoc exports keep that same counter.
    require(re.fullmatch(r"[1-9][0-9]{7}", requested or "")
            and int(requested) > 18_000_047,
            "Provide the separately admitted unused IOS_BUILD_NUMBER above 18000047.")
    return requested


def local_build_number(value):
    # Preserve the legacy local range; current source-bound reservations are
    # allocated separately, rather than inferred from this historical helper.
    require(re.fullmatch(r"8[0-9]{6}", value or "") and int(value) > 8_000_999,
            "Local build number must be between 8001000 and 8999999; verify it is unused.")
    return value


def decode_secret(name, limit):
    value = os.environ.get(name, "")
    require(value and len(value) < limit * 2, f"Configure {name} in apple-signing.")
    try:
        result = base64.b64decode("".join(value.split()), validate=True)
    except ValueError:
        raise ValueError(f"Invalid base64 in {name}.") from None
    require(0 < len(result) < limit, f"Invalid size for {name}.")
    return result


def read_profile_cms(encoded, limit=PROFILE_LIMIT, timeout=PROFILE_PREFLIGHT_TIMEOUT):
    """Verify CMS contents, not certificate trust; never write profile bytes to disk."""
    require(0 < len(encoded) < limit, "Invalid profile size.")
    process = subprocess.Popen(
        ["openssl", "cms", "-verify", "-noverify", "-inform", "DER", "-binary"],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
    )
    expired = threading.Event()

    def stop():
        expired.set()
        try:
            process.kill()
        except OSError:
            pass

    def write_input():
        try:
            process.stdin.write(encoded)
            process.stdin.close()
        except (OSError, ValueError):
            pass

    timer = threading.Timer(timeout, stop)
    timer.daemon = True
    writer = threading.Thread(target=write_input, daemon=True)
    timer.start()
    writer.start()
    try:
        # A bounded read prevents a malformed tool response filling memory. The
        # independent deadline also covers blocked writes/reads, not just wait().
        contents = process.stdout.read(limit + 1)
        require(0 < len(contents) < limit, "Invalid profile content size.")
        require(process.wait(timeout=timeout) == 0 and not expired.is_set(), "Profile CMS verification failed.")
        return contents
    finally:
        timer.cancel()
        if process.poll() is None:
            process.kill()
        process.wait(timeout=timeout)
        writer.join(timeout=timeout)
        process.stdin.close()
        process.stdout.close()


def profile_preflight():
    """Cheap capability check only; native profile/signature checks remain required."""
    try:
        encoded = decode_secret("IOS_APP_STORE_PROFILE_BASE64", PROFILE_LIMIT)
        profile = plistlib.loads(read_profile_cms(encoded))
        validate_profile(profile, os.environ.get("APPLE_TEAM_ID"), distribution="app-store")
    except Exception:
        # Never surface decoded values, tool output, device IDs or credential bytes.
        raise ValueError("App Store profile preflight failed; verify profile format, expiry, team and required capabilities (push, Apple sign-in, multicast).") from None
    print("App Store profile capability preflight passed; native signing verification remains required.")


def watch_group_mode():
    mode = os.environ.get("AMBLE_WATCH_APP_GROUP", "")
    require(mode in ("", "0", "1"), "Set AMBLE_WATCH_APP_GROUP to 1, 0 or leave it unset.")
    return mode


def has_watch_group(entitlements):
    groups = (entitlements or {}).get("com.apple.security.application-groups")
    return isinstance(groups, list) and WATCH_APP_GROUP in groups


def decide_watch_group(profile_entitlements, mode):
    """Whether to sign the watch targets with the App Group. profile_entitlements maps each
    watch bundle id to its profile's entitlements, or None when the profile was not found."""
    if mode == "0":
        return False
    missing = [bundle for bundle in WATCH_BUNDLE_IDS if not has_watch_group(profile_entitlements.get(bundle))]
    if not missing:
        return True
    require(mode != "1", f"These watch profiles lack the App Group {WATCH_APP_GROUP}: {', '.join(missing)}. "
            "Assign the group to the App ID and regenerate its profile.")
    return False


def installed_profile_entitlements(uuid):
    require(re.fullmatch(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}", uuid or ""),
            "Watch profile UUID is invalid.")
    for base in PROFILE_DIRECTORIES:
        path = Path.home() / base / (uuid + ".mobileprovision")
        if path.is_file():
            return plistlib.loads(command("security", "cms", "-D", "-i", str(path))).get("Entitlements", {})
    return None


def watch_app_group(settings_path):
    """Reads the watch profiles named in settings.json and decides about the App Group."""
    mode = watch_group_mode()
    if mode == "0":
        return False
    profiles = json.loads(Path(settings_path).read_text()).get("watch") or {}
    found = {bundle: installed_profile_entitlements(profiles[bundle])
             for bundle in WATCH_BUNDLE_IDS if bundle in profiles}
    enabled = decide_watch_group(found, mode)
    if not enabled:
        # Say why on stderr: stdout carries the answer.
        missing = [bundle for bundle in WATCH_BUNDLE_IDS if not has_watch_group(found.get(bundle))]
        print(f"Building without watch face counts: no {WATCH_APP_GROUP} in the profile for {', '.join(missing)}.",
              file=sys.stderr)
    return enabled


def verify_watch_group(app):
    """The signed watch app and widget share the App Group, or neither does. Returns whether
    the watch face counts ship, or None for a build without a watch app."""
    watch_apps = sorted((app / "Watch").glob("*.app")) if (app / "Watch").is_dir() else []
    if not watch_apps:
        return None
    bundles = [watch_apps[0], *sorted((watch_apps[0] / "PlugIns").glob("*.appex"))]
    signed = [has_watch_group(plistlib.loads(command("codesign", "--display", "--entitlements", ":-", str(bundle))))
              for bundle in bundles]
    require(all(signed) or not any(signed), "The watch app and its widget do not share the watch App Group.")
    enabled = len(bundles) > 1 and all(signed)
    require(watch_group_mode() != "1" or enabled, "The signed watch app is missing the watch App Group.")
    return enabled


def install_profile(source, uuid, directory, state):
    """Records each copy before writing it, so cleanup removes partial installs too."""
    for base in PROFILE_DIRECTORIES:
        target = Path.home() / base / (uuid + ".mobileprovision")
        require(not target.exists(), "Runner already contains this profile; use a fresh hosted runner.")
        target.parent.mkdir(parents=True, exist_ok=True)
        state["profiles"].append(str(target))
        (directory / "state.json").write_text(json.dumps(state))
        shutil.copyfile(source, target)


def install_watch_profiles(directory, team, certificate, distribution, state):
    require(distribution == "app-store", "The watch app is signed for App Store distribution only.")
    installed = {}
    for index, (bundle_id, name) in enumerate(WATCH_PROFILE_SECRETS.items()):
        source = directory / f"watch-{index}.mobileprovision"
        source.write_bytes(decode_secret(name, PROFILE_LIMIT))
        try:
            profile = plistlib.loads(command("security", "cms", "-D", "-i", str(source)))
        except Exception:
            raise ValueError(f"{name}: not a readable provisioning profile for {bundle_id}.") from None
        installed[bundle_id] = validate_watch_profile(profile, bundle_id, team, certificate)
        install_profile(source, installed[bundle_id], directory, state)
    return installed


def require_profile_app_group(profile, secret, bundle_id):
    groups = profile.get("Entitlements", {}).get("com.apple.security.application-groups")
    require(isinstance(groups, list) and APP_GROUP in groups,
            f"{secret}: the profile for {bundle_id} lacks App Group {APP_GROUP}.")


def install_widgets_profile(directory, team, certificate, distribution, state):
    require(distribution == "app-store", "The widgets extension is signed for App Store distribution only.")
    source = directory / "widgets.mobileprovision"
    source.write_bytes(decode_secret(WIDGETS_PROFILE_SECRET, PROFILE_LIMIT))
    try:
        profile = plistlib.loads(command("security", "cms", "-D", "-i", str(source)))
    except Exception:
        raise ValueError(f"{WIDGETS_PROFILE_SECRET}: not a readable provisioning profile for {WIDGETS_BUNDLE_ID}.") from None
    uuid = validate_watch_profile(profile, WIDGETS_BUNDLE_ID, team, certificate)
    # The Plan limits widget reads the snapshot from the shared App Group.
    require_profile_app_group(profile, WIDGETS_PROFILE_SECRET, WIDGETS_BUNDLE_ID)
    install_profile(source, uuid, directory, state)
    return {WIDGETS_BUNDLE_ID: uuid}


def install_share_extension_profile(directory, team, certificate, distribution, state):
    require(distribution == "app-store", "The share extension is signed for App Store distribution only.")
    source = directory / "share-extension.mobileprovision"
    source.write_bytes(decode_secret(SHARE_EXTENSION_PROFILE_SECRET, PROFILE_LIMIT))
    try:
        profile = plistlib.loads(command("security", "cms", "-D", "-i", str(source)))
    except Exception:
        raise ValueError(f"{SHARE_EXTENSION_PROFILE_SECRET}: not a readable provisioning profile for {SHARE_EXTENSION_ID}.") from None
    uuid = validate_watch_profile(profile, SHARE_EXTENSION_ID, team, certificate)
    require_profile_app_group(profile, SHARE_EXTENSION_PROFILE_SECRET, SHARE_EXTENSION_ID)
    install_profile(source, uuid, directory, state)
    return {SHARE_EXTENSION_ID: uuid}


def install(directory, local_number=None):
    number = local_build_number(local_number) if local_number is not None else build_number(
        os.environ.get("GITHUB_RUN_NUMBER"), os.environ.get("IOS_BUILD_NUMBER"))
    require(not directory.exists(), "Signing directory already exists.")
    directory.mkdir(mode=0o700)
    profile_path = directory / "profile.mobileprovision"
    distribution = os.environ.get("IOS_DISTRIBUTION", "ad-hoc")
    distribution_method(distribution)
    profile_secret = "IOS_APP_STORE_PROFILE_BASE64" if distribution == "app-store" else "IOS_AD_HOC_PROFILE_BASE64"
    profile_path.write_bytes(decode_secret(profile_secret, 4 * 1024**2))
    profile = plistlib.loads(command("security", "cms", "-D", "-i", str(profile_path)))
    metadata = validate_profile(profile, os.environ.get("APPLE_TEAM_ID"), distribution=distribution)
    p12 = directory / "certificate.p12"
    p12.write_bytes(decode_secret("IOS_DISTRIBUTION_P12_BASE64", 1024**2))
    password = os.environ.get("IOS_DISTRIBUTION_P12_PASSWORD", "")
    require(password, "Configure IOS_DISTRIBUTION_P12_PASSWORD in apple-signing.")
    keychain = directory / "signing.keychain-db"
    # Save ownership before mutation, so the always() cleanup handles partial imports too.
    state = {"keychains": shlex.split(command("security", "list-keychains", "-d", "user").decode()), "profiles": []}
    (directory / "state.json").write_text(json.dumps(state))
    key_password = secrets.token_hex(32)
    command("security", "create-keychain", "-p", key_password, str(keychain))
    command("security", "set-keychain-settings", "-lut", "21600", str(keychain))
    command("security", "unlock-keychain", "-p", key_password, str(keychain))
    command("security", "import", str(p12), "-P", password, "-t", "cert", "-f", "pkcs12", "-k", str(keychain), "-T", "/usr/bin/codesign")
    command("security", "set-key-partition-list", "-S", "apple-tool:,apple:,codesign:", "-s", "-k", key_password, str(keychain))
    command("security", "list-keychains", "-d", "user", "-s", str(keychain), *state["keychains"])
    identities = command("security", "find-identity", "-v", "-p", "codesigning", str(keychain)).decode()
    distribution_identities = re.findall(r'([A-F0-9]{40}) "(?:Apple Distribution|iPhone Distribution):[^"\n]+"', identities)
    matches = [cert for cert in distribution_identities if cert in metadata["certificates"]]
    require(len(matches) == 1, "Expected one valid distribution identity matching the profile.")
    metadata["certificate"] = matches[0]
    metadata["buildNumber"] = number
    install_profile(profile_path, metadata["uuid"], directory, state)
    if os.environ.get("AMBLE_WATCH_COMPANION") == "1":
        metadata["watch"] = install_watch_profiles(directory, metadata["team"], matches[0], distribution, state)
    if os.environ.get("AMBLE_WIDGETS") == "1":
        metadata["widgets"] = install_widgets_profile(directory, metadata["team"], matches[0], distribution, state)
    if os.environ.get("AMBLE_SHARE_IN") == "1":
        metadata["shareExtension"] = install_share_extension_profile(directory, metadata["team"], matches[0], distribution, state)
    (directory / "settings.json").write_text(json.dumps(metadata))
    (directory / "ExportOptions.plist").write_bytes(plistlib.dumps(export_options(
        metadata["team"], metadata["uuid"], matches[0], distribution,
        watch_profiles=metadata.get("watch"), share_extension_profiles=metadata.get("shareExtension"),
        widgets_profiles=metadata.get("widgets"))))
    p12.unlink()
    print("Distribution profile and matching signing identity prepared.")


def verify_share_extension_group(app, app_entitlements, metadata=None):
    """When the build embeds the Share-in extension, the app and the extension must both be
    signed with the shared App Group. Builds without the extension are not affected."""
    extensions = []
    for appex in sorted((app / "PlugIns").glob("*.appex")) if (app / "PlugIns").is_dir() else []:
        info_path = appex / "Info.plist"
        if info_path.is_file() and plistlib.loads(info_path.read_bytes()).get("CFBundleIdentifier") == SHARE_EXTENSION_ID:
            extensions.append(appex)
    if not extensions:
        return
    require(len(extensions) == 1, "Expected one Share-in extension.")
    groups = app_entitlements.get("com.apple.security.application-groups")
    require(isinstance(groups, list) and APP_GROUP in groups, "Signed app is missing the Share-in App Group.")
    extension_entitlements = plistlib.loads(command("codesign", "--display", "--entitlements", ":-", str(extensions[0])))
    extension_groups = extension_entitlements.get("com.apple.security.application-groups")
    require(isinstance(extension_groups, list) and APP_GROUP in extension_groups, "Signed Share-in extension is missing the App Group.")
    if metadata is not None:
        expected = (metadata.get("shareExtension") or {}).get(SHARE_EXTENSION_ID)
        require(expected, "Share-in lane has no installed share extension profile.")
        profile = plistlib.loads(command("security", "cms", "-D", "-i", str(extensions[0] / "embedded.mobileprovision")))
        require(validate_watch_profile(profile, SHARE_EXTENSION_ID, metadata["team"], metadata["certificate"]) == expected,
                "Export substituted a different share extension profile.")


def verify_widgets_extension(app, metadata):
    """A AMBLE_WIDGETS=1 build embeds exactly one widgets extension, signed by the app's
    distribution certificate with the installed widgets profile. Returns whether it shipped."""
    if os.environ.get("AMBLE_WIDGETS") != "1":
        return False
    extension = app / "PlugIns" / "AmbleWidgets.appex"
    require(extension.is_dir(), "Widgets lane exported an app without the AmbleWidgets.appex.")
    info = plistlib.loads((extension / "Info.plist").read_bytes())
    require(info.get("CFBundleIdentifier") == WIDGETS_BUNDLE_ID, "Widgets extension app ID mismatch.")
    require(info.get("CFBundleVersion") == metadata["buildNumber"], "Widgets extension build number mismatch.")
    expected = (metadata.get("widgets") or {}).get(WIDGETS_BUNDLE_ID)
    require(expected, "Widgets lane has no installed widgets profile.")
    profile = plistlib.loads(command("security", "cms", "-D", "-i", str(extension / "embedded.mobileprovision")))
    require(validate_watch_profile(profile, WIDGETS_BUNDLE_ID, metadata["team"], metadata["certificate"]) == expected,
            "Export substituted a different widgets profile.")
    entitlements = plistlib.loads(command("codesign", "--display", "--entitlements", ":-", str(extension)))
    require(entitlements.get("application-identifier") == f"{metadata['team']}.{WIDGETS_BUNDLE_ID}",
            "Signed widgets extension app ID mismatch.")
    require(entitlements.get("get-task-allow") is False, "Widgets extension allows development debugging.")
    groups = entitlements.get("com.apple.security.application-groups")
    require(isinstance(groups, list) and APP_GROUP in groups,
            "Signed widgets extension is missing the App Group.")
    return True


def verify_app(app, directory, version):
    metadata = json.loads((directory / "settings.json").read_text())
    info = plistlib.loads((app / "Info.plist").read_bytes())
    require(info.get("CFBundleIdentifier") == BUNDLE_ID, "Built app ID mismatch.")
    require(info.get("CFBundleShortVersionString") == version, "Built app version mismatch.")
    require(info.get("CFBundleVersion") == metadata["buildNumber"], "Built app number mismatch.")
    require(info.get("CFBundleSupportedPlatforms") == ["iPhoneOS"], "Expected an iPhone device build.")
    require((app / "main.jsbundle").stat().st_size > 1024, "Missing bundled JavaScript.")
    if os.environ.get("AMBLE_SHARE_IN") == "1":
        require((app / "PlugIns" / "ShareExtension.appex").is_dir(),
                "Share-in lane exported an app without the ShareExtension.appex.")
    command("codesign", "--verify", "--deep", "--strict", str(app))
    signature = subprocess.run(["codesign", "-dv", "--verbose=4", str(app)], capture_output=True, check=True).stderr.decode()
    require(f"TeamIdentifier={metadata['team']}\n" in signature, "Signature team mismatch.")
    require(re.search(r"^Authority=(Apple Distribution|iPhone Distribution):", signature, re.M), "App has no distribution signature.")
    certificate_prefix = directory / "exported-certificate-"
    command("codesign", "--display", f"--extract-certificates={certificate_prefix}", str(app))
    actual_certificate = Path(str(certificate_prefix) + "0").read_bytes()
    require(hashlib.sha1(actual_certificate).hexdigest().upper() == metadata["certificate"], "Export signing certificate mismatch.")
    entitlements = plistlib.loads(command("codesign", "--display", "--entitlements", ":-", str(app)))
    require(entitlements.get("application-identifier") == f"{metadata['team']}.{BUNDLE_ID}", "Signed app ID mismatch.")
    require(entitlements.get("get-task-allow") is False, "App allows development debugging.")
    require(entitlements.get("aps-environment") == "production", "Signed push environment mismatch.")
    require(entitlements.get("com.apple.developer.applesignin") == ["Default"], "Signed Apple sign-in entitlement missing.")
    require(entitlements.get("com.apple.developer.declared-age-range") is True, "Signed Declared Age Range entitlement missing.")
    require(entitlements.get("com.apple.developer.networking.multicast") is True, "Signed multicast entitlement missing or invalid.")
    verify_share_extension_group(app, entitlements, metadata)
    watch_counts = verify_watch_group(app)
    widgets = verify_widgets_extension(app, metadata)
    if widgets:
        groups = entitlements.get("com.apple.security.application-groups")
        require(isinstance(groups, list) and APP_GROUP in groups,
                "Signed app is missing the widgets App Group.")
    profile = plistlib.loads(command("security", "cms", "-D", "-i", str(app / "embedded.mobileprovision")))
    embedded = validate_profile(profile, metadata["team"], distribution=metadata["distribution"])
    require(embedded["uuid"] == metadata["uuid"], "Export substituted a different profile.")
    require(metadata["certificate"] in embedded["certificates"], "Export profile certificate mismatch.")
    require(command("lipo", "-archs", str(app / info["CFBundleExecutable"])).decode().strip() == "arm64", "Expected arm64.")
    return {"passed": True, "bundleId": BUNDLE_ID, "version": version, "build": metadata["buildNumber"],
            "method": metadata["distribution"], "registeredDeviceCount": embedded["deviceCount"], "profileExpires": embedded["expires"],
            **({} if watch_counts is None else {"watchFaceCounts": watch_counts}),
            **({"widgets": True} if widgets else {})}


def cleanup(directory):
    if not directory.exists():
        return
    state_path = directory / "state.json"
    if state_path.exists():
        state = json.loads(state_path.read_text())
        command("security", "list-keychains", "-d", "user", "-s", *state["keychains"])
        keychain = directory / "signing.keychain-db"
        if keychain.exists():
            command("security", "delete-keychain", str(keychain))
        for path in state["profiles"]:
            Path(path).unlink(missing_ok=True)
    shutil.rmtree(directory)


if __name__ == "__main__":
    try:
        if len(sys.argv) == 2 and sys.argv[1] == "counter-preflight":
            print(json.dumps({"buildNumber": build_number(
                os.environ.get("GITHUB_RUN_NUMBER"), os.environ.get("IOS_BUILD_NUMBER"))}))
            sys.exit(0)
        if len(sys.argv) == 2 and sys.argv[1] == "profile-preflight":
            profile_preflight()
            sys.exit(0)
        if len(sys.argv) == 3 and sys.argv[1] == "watch-app-group":
            print("1" if watch_app_group(sys.argv[2]) else "0")
            sys.exit(0)
        signing = Path(os.environ["RUNNER_TEMP"]) / "amble-apple-signing"
        if sys.argv[1] == "install":
            install(signing)
        elif sys.argv[1] == "install-local":
            require(len(sys.argv) == 3, "Use install-local with an unused local build number.")
            require(not os.environ.get("GITHUB_ACTIONS"), "Use the workflow build counter in GitHub Actions.")
            install(signing, sys.argv[2])
        elif sys.argv[1] == "cleanup":
            cleanup(signing)
        elif sys.argv[1] == "verify":
            print(json.dumps(verify_app(Path(sys.argv[2]), signing, sys.argv[3])))
        else:
            raise ValueError("Use install, install-local BUILD_NUMBER, verify, watch-app-group SETTINGS or cleanup.")
    except Exception as error:
        # Subprocess errors may contain credential arguments. Never print repr/tracebacks.
        print(str(error) if isinstance(error, ValueError) else "Apple signing operation failed.", file=sys.stderr)
        sys.exit(1)
