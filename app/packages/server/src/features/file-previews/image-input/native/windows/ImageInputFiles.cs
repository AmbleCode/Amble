// First-party Windows private image-input directory owner. No image bytes on stdout.
// Framework 4.x, Windows x64. The decoder supervisor is intentionally separate.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;

internal static class ImageInputFiles {
  const uint QueryLimitedInformation = 0x1000;
  const uint StillActive = 259;
  static readonly SecurityIdentifier User = WindowsIdentity.GetCurrent().User;
  static readonly SecurityIdentifier SystemUser = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
  static readonly Regex OwnerName = new Regex("^owner-[a-f0-9]{32}$", RegexOptions.CultureInvariant);
  static readonly Regex RequestName = new Regex("^request-[a-f0-9]{32}$", RegexOptions.CultureInvariant);
  static readonly Regex ImageName = new Regex("^[a-f0-9]{64}\\.(png|jpg|gif|webp)(\\.part)?$", RegexOptions.CultureInvariant);
  const string RecordName = "owner.txt";

  [StructLayout(LayoutKind.Sequential)] struct FileTime { public uint Low; public uint High; }
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetProcessTimes(IntPtr process, out FileTime created, out FileTime exited, out FileTime kernel, out FileTime user);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

  sealed class OwnerRecord {
    internal uint Pid;
    internal ulong Created;
    internal string Name;
  }

  static void Require(bool condition) {
    if (!condition) throw new InvalidOperationException("IMAGE_INPUT_FILES_DENIED");
  }

  static ulong ToUInt64(FileTime time) { return ((ulong)time.High << 32) | time.Low; }

  // null means a definitely absent/exited process. Other inspection errors deny
  // recovery; access denied is never confused with a dead owner.
  static ulong? LiveCreation(uint pid) {
    Require(pid != 0);
    IntPtr process = OpenProcess(QueryLimitedInformation, false, pid);
    if (process == IntPtr.Zero) {
      if (Marshal.GetLastWin32Error() == 87) return null;
      throw new InvalidOperationException("IMAGE_INPUT_OWNER_UNQUERYABLE");
    }
    try {
      uint code;
      FileTime created, exited, kernel, user;
      Require(GetProcessTimes(process, out created, out exited, out kernel, out user));
      Require(GetExitCodeProcess(process, out code));
      return code == StillActive ? (ulong?)ToUInt64(created) : null;
    } finally { CloseHandle(process); }
  }

  static string RootPath(string input) {
    string root = Path.GetFullPath(input).TrimEnd(Path.DirectorySeparatorChar);
    Require(root.Length > 3 && root.Length < 220 && root[1] == ':' && root[2] == '\\');
    Require(String.Equals(root, input.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase));
    CheckAncestors(root);
    return root;
  }

  static void CheckAncestors(string path) {
    string cursor = path;
    while (!String.IsNullOrEmpty(cursor)) {
      if (Directory.Exists(cursor) || File.Exists(cursor))
        Require((File.GetAttributes(cursor) & FileAttributes.ReparsePoint) == 0);
      cursor = Path.GetDirectoryName(cursor);
    }
  }

  static DirectorySecurity PrivateDirectorySecurity() {
    DirectorySecurity security = new DirectorySecurity();
    security.SetOwner(User);
    security.SetAccessRuleProtection(true, false);
    foreach (SecurityIdentifier sid in new[] { User, SystemUser })
      security.AddAccessRule(new FileSystemAccessRule(sid, FileSystemRights.FullControl,
        InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
        PropagationFlags.None, AccessControlType.Allow));
    return security;
  }

  static void VerifyAcl(string path, bool directory, bool protectedDirectory) {
    FileSystemSecurity security = directory
      ? (FileSystemSecurity)Directory.GetAccessControl(path, AccessControlSections.Access | AccessControlSections.Owner)
      : File.GetAccessControl(path, AccessControlSections.Access | AccessControlSections.Owner);
    if (protectedDirectory) Require(security.AreAccessRulesProtected);
    bool userControl = false;
    foreach (FileSystemAccessRule rule in security.GetAccessRules(true, true, typeof(SecurityIdentifier))) {
      SecurityIdentifier sid = (SecurityIdentifier)rule.IdentityReference;
      Require(rule.AccessControlType == AccessControlType.Allow && (sid == User || sid == SystemUser));
      if (sid == User && (rule.FileSystemRights & FileSystemRights.FullControl) == FileSystemRights.FullControl)
        userControl = true;
    }
    Require(userControl);
    // Directory ownership is explicit at creation. Files inherit only private ACEs;
    // elevated Windows tokens may choose Administrators as the file's default owner.
    if (directory) Require((SecurityIdentifier)security.GetOwner(typeof(SecurityIdentifier)) == User);
  }

  static void VerifyDirectory(string path) {
    CheckAncestors(path);
    Require(Directory.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) == 0);
    VerifyAcl(path, true, true);
  }

  static void CreatePrivateDirectory(string path) {
    CheckAncestors(path);
    Require(!Directory.Exists(path) && !File.Exists(path));
    Directory.CreateDirectory(path, PrivateDirectorySecurity());
    VerifyDirectory(path);
  }

  static OwnerRecord ReadRecord(string ownerDirectory) {
    VerifyDirectory(ownerDirectory);
    string file = Path.Combine(ownerDirectory, RecordName);
    Require(File.Exists(file) && (File.GetAttributes(file) & FileAttributes.ReparsePoint) == 0);
    VerifyAcl(file, false, false);
    Require(new FileInfo(file).Length <= 256);
    string[] fields = File.ReadAllText(file, Encoding.UTF8).Split('\n');
    uint pid = 0; ulong created = 0;
    Require(fields.Length == 4 && (fields[0] == "amble-image-input-v1" || fields[0] == "amble-image-input-v1"));
    Require(UInt32.TryParse(fields[1], NumberStyles.None, CultureInfo.InvariantCulture, out pid) && pid != 0);
    Require(UInt64.TryParse(fields[2], NumberStyles.None, CultureInfo.InvariantCulture, out created) && created != 0);
    Require(fields[3] == Path.GetFileName(ownerDirectory) && OwnerName.IsMatch(fields[3]));
    return new OwnerRecord { Pid = pid, Created = created, Name = fields[3] };
  }

  static OwnerRecord RequireLiveOwner(string ownerDirectory, uint pid) {
    OwnerRecord owner = ReadRecord(ownerDirectory);
    Require(owner.Pid == pid && LiveCreation(pid) == owner.Created);
    return owner;
  }

  static void VerifyRequest(string directory) {
    Require(RequestName.IsMatch(Path.GetFileName(directory)));
    VerifyDirectory(directory);
    foreach (string entry in Directory.GetFileSystemEntries(directory)) {
      Require(ImageName.IsMatch(Path.GetFileName(entry)) && !Directory.Exists(entry));
      Require((File.GetAttributes(entry) & FileAttributes.ReparsePoint) == 0);
      VerifyAcl(entry, false, false);
    }
  }

  static void RemoveRequest(string directory) {
    VerifyRequest(directory);
    // Entire finite tree was checked: one private directory, image files only.
    foreach (string file in Directory.GetFiles(directory)) File.Delete(file);
    Directory.Delete(directory, false);
    Require(!Directory.Exists(directory));
  }

  static void RemoveOwner(string directory) {
    ReadRecord(directory);
    foreach (string entry in Directory.GetFileSystemEntries(directory)) {
      if (Path.GetFileName(entry) == RecordName) continue;
      VerifyRequest(entry);
    }
    foreach (string request in Directory.GetDirectories(directory)) RemoveRequest(request);
    File.Delete(Path.Combine(directory, RecordName));
    Directory.Delete(directory, false);
    Require(!Directory.Exists(directory));
  }

  static void Recover(string root) {
    foreach (string entry in Directory.GetFileSystemEntries(root)) {
      Require(OwnerName.IsMatch(Path.GetFileName(entry)) && Directory.Exists(entry));
      OwnerRecord owner = ReadRecord(entry);
      ulong? live = LiveCreation(owner.Pid);
      // The exact creation time distinguishes a reused PID from this dead owner.
      if (!live.HasValue || live.Value != owner.Created) RemoveOwner(entry);
    }
  }

  static void Initialize(string root, string name, uint pid) {
    if (!Directory.Exists(root)) CreatePrivateDirectory(root);
    VerifyDirectory(root);
    Recover(root);
    ulong? created = LiveCreation(pid);
    Require(created.HasValue);
    string owner = Path.Combine(root, name);
    CreatePrivateDirectory(owner);
    try {
      string record = String.Join("\n", new[] { "amble-image-input-v1", pid.ToString(CultureInfo.InvariantCulture),
        created.Value.ToString(CultureInfo.InvariantCulture), name });
      using (FileStream file = new FileStream(Path.Combine(owner, RecordName), FileMode.CreateNew,
        FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough)) {
        byte[] bytes = new UTF8Encoding(false).GetBytes(record);
        file.Write(bytes, 0, bytes.Length);
        file.Flush(true);
      }
      RequireLiveOwner(owner, pid);
    } catch {
      // No image input can exist before initialization has returned success.
      string record = Path.Combine(owner, RecordName);
      if (File.Exists(record)) File.Delete(record);
      Directory.Delete(owner, false);
      throw;
    }
  }

  static int Main(string[] args) {
    try {
      Require(args.Length == 4 || args.Length == 5);
      string operation = args[0], root = RootPath(args[1]), name = args[2];
      uint pid = 0;
      Require(OwnerName.IsMatch(name) && UInt32.TryParse(args[3], out pid) && pid != 0);
      string owner = Path.Combine(root, name);
      if (operation == "initialize" && args.Length == 4) Initialize(root, name, pid);
      else {
        VerifyDirectory(root);
        RequireLiveOwner(owner, pid);
        if (operation == "dispose" && args.Length == 4) RemoveOwner(owner);
        else {
          Require(args.Length == 5 && RequestName.IsMatch(args[4]));
          string request = Path.Combine(owner, args[4]);
          if (operation == "create-request") CreatePrivateDirectory(request);
          else if (operation == "verify-request") VerifyRequest(request);
          else if (operation == "remove-request") RemoveRequest(request);
          else throw new InvalidOperationException();
        }
      }
      Console.Out.Write("IMAGE_INPUT_FILES_OK\n");
      return 0;
    } catch {
      Console.Out.Write("IMAGE_INPUT_FILES_DENIED\n");
      return 2;
    }
  }
}
