"""Short-lived App Store Connect key handling; no credential content in diagnostics."""

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shlex
import shutil
import subprocess
import sys


def require(condition, message):
    if not condition:
        raise ValueError(message)


def key_material(env):
    key_id = env.get("ASC_API_KEY_ID", "")
    issuer = env.get("ASC_API_ISSUER_ID", "")
    require(re.fullmatch(r"[A-Z0-9]{10}", key_id), "Configure the App Store Connect key ID.")
    require(re.fullmatch(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}", issuer), "Configure the App Store Connect issuer ID.")
    value = env.get("ASC_API_KEY_BASE64", "")
    require(0 < len(value) < 16384, "Configure ASC_API_KEY_BASE64.")
    try:
        key = base64.b64decode("".join(value.split()), validate=True)
    except ValueError:
        raise ValueError("App Store Connect key must be base64.") from None
    require(key.startswith(b"-----BEGIN PRIVATE KEY-----") and b"-----END PRIVATE KEY-----" in key,
            "Expected an App Store Connect private key.")
    return key_id, issuer, key


def install(directory, env):
    key_id, issuer, key = key_material(env)
    directory.mkdir(mode=0o700)
    path = directory / f"AuthKey_{key_id}.p8"
    path.write_bytes(key)
    path.chmod(0o600)
    return path, key_id, issuer


def signing_command(*args):
    result = subprocess.run(args, capture_output=True, check=False, timeout=90)
    require(result.returncode == 0, "macOS keychain operation failed.")
    return result.stdout


def cleanup_macos(directory, run=signing_command):
    if not directory.exists():
        return
    state_path = directory / "state.json"
    try:
        if state_path.exists():
            state = json.loads(state_path.read_text())
            try:
                run("security", "list-keychains", "-d", "user", "-s", *state["keychains"])
            finally:
                keychain = directory / "release.keychain-db"
                if keychain.exists():
                    run("security", "delete-keychain", str(keychain))
    finally:
        shutil.rmtree(directory)


def install_macos(directory, env, run=signing_command):
    team = env.get("APPLE_TEAM_ID", "")
    require(re.fullmatch(r"[A-Z0-9]{10}", team), "Configure APPLE_TEAM_ID.")
    encoded = env.get("MAC_CSC_LINK", "")
    password = env.get("MAC_CSC_KEY_PASSWORD", "")
    require(0 < len(encoded) < 4 * 1024**2, "Configure a base64 Developer ID P12 in MAC_CSC_LINK.")
    require(0 < len(password) < 4096 and "\n" not in password and "\r" not in password,
            "Configure the Developer ID P12 password.")
    try:
        p12 = base64.b64decode("".join(encoded.split()), validate=True)
    except ValueError:
        raise ValueError("MAC_CSC_LINK must contain a base64 Developer ID P12.") from None
    require(len(p12) > 0, "Developer ID P12 is empty.")
    original = shlex.split(run("security", "list-keychains", "-d", "user").decode())
    require(original, "Cannot preserve the runner's keychain search list.")
    directory.mkdir(mode=0o700)
    keychain = directory / "release.keychain-db"
    try:
        state = directory / "state.json"
        state.write_text(json.dumps({"keychains": original}))
        state.chmod(0o600)
        p12_path, password_path = directory / "developer-id.p12", directory / "p12-password"
        p12_path.write_bytes(p12)
        password_path.write_text(password)
        p12_path.chmod(0o600)
        password_path.chmod(0o600)
        keychain_password = secrets.token_urlsafe(32)
        run("security", "create-keychain", "-p", keychain_password, str(keychain))
        run("security", "set-keychain-settings", "-t", "7200", "-l", str(keychain))
        run("security", "unlock-keychain", "-p", keychain_password, str(keychain))
        run("security", "import", str(p12_path), "-k", str(keychain), "-P", password,
            "-T", "/usr/bin/codesign", "-T", "/usr/bin/security")
        run("security", "set-key-partition-list", "-S", "apple-tool:,apple:,codesign:",
            "-s", "-k", keychain_password, str(keychain))
        run("security", "unlock-keychain", "-p", keychain_password, str(keychain))
        run("security", "list-keychains", "-d", "user", "-s", str(keychain), *original)
        listing = run("security", "find-identity", "-v", "-p", "codesigning", str(keychain)).decode()
        identities = re.findall(r'"(Developer ID Application: [^"\r\n]+ \(' + team + r'\))"', listing)
        require(len(identities) == 1, "Expected one valid Developer ID Application identity for APPLE_TEAM_ID.")
        identity = identities[0]
        return {
            "CSC_NAME": identity.removeprefix("Developer ID Application: "),
            "CSC_KEYCHAIN": str(keychain),
            "AMBLE_SIGNING_IDENTITY": identity,
            "AMBLE_MAC_P12": str(p12_path),
            "AMBLE_MAC_P12_PASSWORD_FILE": str(password_path),
        }
    except Exception:
        cleanup_macos(directory, run)
        raise


def verified_ipa(directory, version):
    require(re.fullmatch(r"\d+\.\d+\.\d+", version), "Invalid IPA version.")
    name = f"Amble-Foundation-{version}-ios-app-store.ipa"
    require(not directory.is_symlink() and directory.is_dir(), "Invalid IPA directory.")
    require(sorted(p.name for p in directory.iterdir()) == sorted([name, "SHA256SUMS.txt"]), "Expected only one IPA and its checksum.")
    ipa, checksum = directory / name, directory / "SHA256SUMS.txt"
    require(all(p.is_file() and not p.is_symlink() for p in [ipa, checksum]), "IPA assets must be regular files.")
    require(64 < ipa.stat().st_size < 2**31 and checksum.stat().st_size < 1024, "Invalid IPA asset size.")
    digest = hashlib.sha256()
    with ipa.open("rb") as stream:
        require(stream.read(4) == b"PK\x03\x04", "Expected an IPA ZIP archive.")
        stream.seek(0)
        for chunk in iter(lambda: stream.read(1024**2), b""):
            digest.update(chunk)
    require(checksum.read_text().strip() == f"{digest.hexdigest()}  {name}", "IPA checksum mismatch.")
    return ipa


def main():
    directory = Path(os.environ["RUNNER_TEMP"]) / "amble-asc-key"
    action = sys.argv[1]
    if action == "cleanup":
        try:
            cleanup_macos(Path(os.environ["RUNNER_TEMP"]) / "amble-mac-signing")
        finally:
            if directory.exists():
                shutil.rmtree(directory)
        return
    if action == "macos-signing":
        values = install_macos(Path(os.environ["RUNNER_TEMP"]) / "amble-mac-signing", os.environ)
        with open(os.environ["GITHUB_ENV"], "a") as env_file:
            for name, value in values.items():
                env_file.write(f"{name}={value}\n")
        return
    if action == "notarization-key":
        path, key_id, issuer = install(directory, os.environ)
        with open(os.environ["GITHUB_ENV"], "a") as env_file:
            env_file.write(f"APPLE_API_KEY={path}\nAPPLE_API_KEY_ID={key_id}\nAPPLE_API_ISSUER={issuer}\n")
        return
    require(action == "upload", "Use macos-signing, notarization-key, upload or cleanup.")
    ipa = verified_ipa(Path(sys.argv[2]), sys.argv[3])
    require(not directory.exists(), "App Store Connect key directory already exists.")
    try:
        path, key_id, issuer = install(directory, os.environ)
        # Xcode's documented key-directory lookup avoids storing the key in the account home.
        result = subprocess.run(["xcrun", "altool", "--upload-app", "-f", str(ipa), "--type", "ios",
                                 "--apiKey", key_id, "--apiIssuer", issuer],
                                env={**os.environ, "API_PRIVATE_KEYS_DIR": str(path.parent)},
                                capture_output=True, timeout=540, check=False)
        require(result.returncode == 0, "App Store Connect upload failed; check the app record, key permissions and build number before retrying.")
        print("Upload accepted. Apple processing and TestFlight availability are separate checks in App Store Connect.")
    finally:
        if directory.exists():
            shutil.rmtree(directory)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(str(error) if isinstance(error, ValueError) else "Apple cloud credential operation failed.", file=sys.stderr)
        sys.exit(1)
