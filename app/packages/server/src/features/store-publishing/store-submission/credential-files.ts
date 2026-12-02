import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
  type Stats,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import { STORE_LOCAL_DIRECTORY } from "./store-paths.js";

const CREDENTIAL_FILES = new Set([
  "play-service-account.json",
  "asc-api-key.json",
  "signing-repo.json",
  "match-password",
  "web-vercel-token",
  "web-netlify-token",
  "web-railway-token",
  "web-replit-token",
  "web-cloudflare-token",
  "web-fly-token",
  "web-surge-token",
]);

function storageDenied(): never {
  throw new StoreSubmissionError(
    STORE_SUBMISSION_CODES.credentialStorageUnsafe,
    "Amble could not safely save this credential. Check that .amble/store and .amble/.gitignore are ordinary files and folders owned by your OS account, then try again.",
  );
}

function sameObject(left: Stats, right: Stats): boolean {
  return left.dev === right.dev && left.ino === right.ino;
}

function currentStat(file: string): Stats | undefined {
  return lstatSync(file, { throwIfNoEntry: false });
}

function plainDirectory(directory: string): Stats {
  const stat = lstatSync(directory);
  const actual = realpathSync(directory);
  const expected = path.resolve(directory);
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (process.platform === "win32"
      ? actual.toLowerCase() !== expected.toLowerCase()
      : actual !== expected)
  )
    storageDenied();
  return stat;
}

function plainFile(file: string): Stats | undefined {
  const stat = currentStat(file);
  if (
    stat &&
    (!stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.nlink !== 1 ||
      (process.platform !== "win32" && stat.uid !== process.getuid?.()))
  )
    storageDenied();
  return stat;
}

/** No secret is passed to PowerShell; this fixed script sets and verifies the native DACL. */
function privateWindowsPath(target: string, directory: boolean): void {
  const literal = target.replaceAll("'", "''");
  const script = `$ErrorActionPreference = 'Stop'
$target = '${literal}'
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$system = [System.Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$previous = Get-Acl -LiteralPath $target
if ($previous.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $user.Value) { exit 2 }
$acl = [System.Security.AccessControl.${directory ? "DirectorySecurity" : "FileSecurity"}]::new()
$acl.SetOwner($user)
$acl.SetAccessRuleProtection($true, $false)
foreach ($sid in @($user, $system)) {
  $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', '${directory ? "ContainerInherit,ObjectInherit" : "None"}', 'None', 'Allow'))
}
[System.IO.${directory ? "Directory" : "File"}]::SetAccessControl($target, $acl)
$verified = Get-Acl -LiteralPath $target
if (-not $verified.AreAccessRulesProtected -or $verified.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $user.Value) { exit 3 }
foreach ($rule in $verified.Access) {
  if ($rule.AccessControlType -ne 'Allow') { continue }
  $sid = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
  if ($sid -ne $user.Value -and $sid -ne $system.Value) { exit 4 }
}
`;
  execFileSync(
    path.join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    ),
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    { stdio: "pipe", windowsHide: true, timeout: 5_000, maxBuffer: 64 * 1024 },
  );
}

function removeDarwinAcl(target: string): void {
  if (process.platform !== "darwin") return;
  // macOS extended allow entries survive chmod's POSIX mode-bit changes.
  execFileSync("/bin/chmod", ["-h", "-N", target], {
    stdio: "pipe",
    timeout: 5_000,
    maxBuffer: 64 * 1024,
  });
}

function privateDirectory(directory: string): Stats {
  if (!currentStat(directory)) mkdirSync(directory, { mode: 0o700 });
  const before = plainDirectory(directory);
  if (process.platform === "win32") {
    privateWindowsPath(directory, true);
  } else {
    const fd = openSync(
      directory,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
    try {
      const opened = fstatSync(fd);
      if (!sameObject(before, opened) || opened.uid !== process.getuid?.()) storageDenied();
      removeDarwinAcl(directory);
      fchmodSync(fd, 0o700);
      if ((fstatSync(fd).mode & 0o777) !== 0o700) storageDenied();
    } finally {
      closeSync(fd);
    }
  }
  if (!sameObject(before, plainDirectory(directory))) storageDenied();
  return before;
}

function assertDirectories(directories: readonly { file: string; stat: Stats }[]): void {
  for (const directory of directories)
    if (!sameObject(directory.stat, plainDirectory(directory.file))) storageDenied();
}

function assertOpened(file: string, fd: number): void {
  const opened = fstatSync(fd);
  const current = plainFile(file);
  if (!current || !sameObject(current, opened) || opened.nlink !== 1) storageDenied();
}

function assertStagingIdentity(file: string, opened: Stats | undefined): void {
  const staged = plainFile(file);
  if (!staged || !opened || !sameObject(staged, opened)) storageDenied();
}

function writePrivateFile(
  file: string,
  content: string,
  directories: readonly { file: string; stat: Stats }[],
  replace: boolean,
): void {
  assertDirectories(directories);
  const previous = plainFile(file);
  if (previous && !replace) return;
  const temporary = replace
    ? path.join(path.dirname(file), `.credential-${randomUUID()}.tmp`)
    : file;
  let fd: number | undefined;
  let owned = false;
  let opened: Stats | undefined;
  try {
    fd = openSync(
      temporary,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0),
      0o600,
    );
    owned = true;
    opened = fstatSync(fd);
    assertOpened(temporary, fd);
    if (process.platform === "win32") privateWindowsPath(temporary, false);
    else {
      removeDarwinAcl(temporary);
      fchmodSync(fd, 0o600);
      if ((fstatSync(fd).mode & 0o777) !== 0o600) storageDenied();
    }
    assertDirectories(directories);
    assertOpened(temporary, fd);
    // Write through the checked descriptor only after private access is established.
    writeFileSync(fd, content, "utf8");
    fsyncSync(fd);
    assertOpened(temporary, fd);
    closeSync(fd);
    fd = undefined;
    assertDirectories(directories);
    const current = plainFile(file);
    if (replace) {
      if (
        previous
          ? !current || !sameObject(previous, current) || previous.ctimeMs !== current.ctimeMs
          : current
      )
        storageDenied();
      assertStagingIdentity(temporary, opened);
      renameSync(temporary, file);
    }
    owned = false;
  } finally {
    if (fd !== undefined) closeSync(fd);
    if (owned) {
      // Remove only our unchanged file under the original directories.
      try {
        assertDirectories(directories);
        const current = plainFile(temporary);
        if (current && opened && sameObject(current, opened)) unlinkSync(temporary);
      } catch {
        /* Keep the original redacted failure. */
      }
    }
  }
}

/** Host adapter for validated store/signing/web credentials; caller retains project authority. */
export function writeStoreCredential(cwd: string, fileName: string, content: string): void {
  try {
    if (!CREDENTIAL_FILES.has(fileName)) storageDenied();
    const root = realpathSync(cwd);
    const directories = [{ file: root, stat: plainDirectory(root) }];
    const local = path.join(root, STORE_LOCAL_DIRECTORY);
    directories.push({ file: local, stat: privateDirectory(local) });
    assertDirectories(directories);
    const store = path.join(local, "store");
    directories.push({ file: store, stat: privateDirectory(store) });
    assertDirectories(directories);
    // An existing ignore file belongs to the user; preserve its rules exactly.
    writePrivateFile(path.join(local, ".gitignore"), "*\n", directories, false);
    writePrivateFile(path.join(store, fileName), content, directories, true);
  } catch {
    // Filesystem/ACL stderr can contain host paths; never return or log the raw cause.
    storageDenied();
  }
}
