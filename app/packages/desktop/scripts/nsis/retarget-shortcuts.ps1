# ADR-0092 and the 2026-11-06 Amble rename: the desktop executable moved from
# "Amble Foundation.exe" to "Amble.exe" and then to "Amble.exe" in the same install folder (the
# installer runs this once per older name). Shortcuts that survived the upgrade (taskbar pins, Start menu pins, Desktop
# and Start menu links, including ones the user created) still name the old executable, which
# no longer exists. Point each one at the new executable in place, keeping its arguments,
# working directory, description and AppUserModelID, so the pin or Jump List stays attached.
#
# Only existing shortcuts whose target is exactly -OldExe are changed. Nothing is created,
# so a shortcut the user deleted stays deleted. A failure never blocks the installer.
#
# Shortcuts a person made themselves (a project folder, Documents, a tools folder) are not in
# the well-known locations, so the user's own folders are also searched a few levels deep,
# bounded by -TimeLimitSeconds so a very large Documents folder cannot stall the install.
param(
  [Parameter(Mandatory = $true)][string]$OldExe,
  [Parameter(Mandatory = $true)][string]$NewExe,
  # Tests and diagnostics: search only these directories instead of the user locations.
  [string[]]$SearchDirectory = @(),
  # Tests and diagnostics: folders searched deeply, in addition to -SearchDirectory.
  [string[]]$UserDirectory = @(),
  [int]$UserDepth = 4,
  [int]$TimeLimitSeconds = 30
)

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AmbleShortcutProperties {
  [StructLayout(LayoutKind.Sequential, Pack = 4)]
  struct PROPERTYKEY { public Guid fmtid; public uint pid; }
  [StructLayout(LayoutKind.Sequential)]
  struct PROPVARIANT { public ushort vt; public ushort r1; public ushort r2; public ushort r3; public IntPtr p; public IntPtr p2; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    void GetCount(out uint count);
    void GetAt(uint index, out PROPERTYKEY key);
    void GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
    void SetValue(ref PROPERTYKEY key, ref PROPVARIANT value);
    void Commit();
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHGetPropertyStoreFromParsingName(string path, IntPtr bindContext, int flags, ref Guid iid, out IPropertyStore store);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT value);
  static PROPERTYKEY AppUserModelId() {
    return new PROPERTYKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
  }
  static IPropertyStore Open(string path) {
    Guid iid = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
    IPropertyStore store;
    SHGetPropertyStoreFromParsingName(path, IntPtr.Zero, 2, ref iid, out store);
    return store;
  }
  public static string GetAppUserModelId(string path) {
    var store = Open(path);
    try {
      var key = AppUserModelId();
      PROPVARIANT value;
      store.GetValue(ref key, out value);
      try { return value.vt == 31 ? Marshal.PtrToStringUni(value.p) : null; }
      finally { PropVariantClear(ref value); }
    } finally { Marshal.ReleaseComObject(store); }
  }
  public static void SetAppUserModelId(string path, string id) {
    var store = Open(path);
    try {
      var key = AppUserModelId();
      var value = new PROPVARIANT { vt = 31, p = Marshal.StringToCoTaskMemUni(id) };
      try { store.SetValue(ref key, ref value); store.Commit(); }
      finally { PropVariantClear(ref value); }
    } finally { Marshal.ReleaseComObject(store); }
  }
}
'@

function Get-SearchDirectories {
  if ($SearchDirectory.Count -gt 0) { return @($SearchDirectory) }
  $pinned = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned'
  @(
    (Join-Path $pinned 'TaskBar'),
    (Join-Path $pinned 'StartMenu'),
    [Environment]::GetFolderPath('Desktop'),
    [Environment]::GetFolderPath('CommonDesktopDirectory'),
    [Environment]::GetFolderPath('Programs'),
    [Environment]::GetFolderPath('CommonPrograms')
  )
}

# Where people keep their own shortcuts. Not the whole profile: AppData and dot-folders are
# large, machine-generated and never hold a hand-made launcher.
function Get-UserDirectories {
  # An explicit test search never reaches into the real profile.
  if ($UserDirectory.Count -gt 0 -or $SearchDirectory.Count -gt 0) { return @($UserDirectory) }
  $found = @(
    [Environment]::GetFolderPath('MyDocuments'),
    [Environment]::GetFolderPath('Desktop'),
    (Join-Path $env:USERPROFILE 'Downloads')
  )
  foreach ($variable in 'OneDrive', 'OneDriveConsumer', 'OneDriveCommercial') {
    $value = [Environment]::GetEnvironmentVariable($variable)
    if ($value) { $found += $value }
  }
  $found | Where-Object { $_ } | Select-Object -Unique
}

function Test-SamePath([string]$Left, [string]$Right) {
  if ([string]::IsNullOrWhiteSpace($Left) -or [string]::IsNullOrWhiteSpace($Right)) { return $false }
  [string]::Equals($Left.Trim('"'), $Right.Trim('"'), [StringComparison]::OrdinalIgnoreCase)
}

$changed = 0
$failed = 0
$deadline = (Get-Date).AddSeconds($TimeLimitSeconds)
$shell = New-Object -ComObject WScript.Shell
$seen = @{}

function Update-Link($file) {
  $key = $file.FullName.ToLowerInvariant()
  if ($seen.ContainsKey($key)) { return }
  $seen[$key] = $true
  try {
    $link = $shell.CreateShortcut($file.FullName)
    if (-not (Test-SamePath $link.TargetPath $OldExe)) { return }
    $aumid = [AmbleShortcutProperties]::GetAppUserModelId($file.FullName)
    $icon = [string]$link.IconLocation
    $iconPath, $iconIndex = $icon -split ',', 2
    $link.TargetPath = $NewExe
    if ([string]::IsNullOrWhiteSpace($iconPath) -or (Test-SamePath $iconPath $OldExe)) {
      $link.IconLocation = if ($iconIndex) { "$NewExe,$iconIndex" } else { "$NewExe,0" }
    }
    $link.Save()
    # Saving rewrites the file; make sure the grouping identity is still attached.
    if ($aumid -and [AmbleShortcutProperties]::GetAppUserModelId($file.FullName) -ne $aumid) {
      [AmbleShortcutProperties]::SetAppUserModelId($file.FullName, $aumid)
    }
    $script:changed++
  } catch {
    $script:failed++
  }
}

# Start menu folders nest one level (a vendor folder); pins and Desktop do not.
foreach ($directory in Get-SearchDirectories) {
  if (-not $directory -or -not (Test-Path -LiteralPath $directory)) { continue }
  foreach ($file in @(Get-ChildItem -LiteralPath $directory -Filter '*.lnk' -File -Recurse -Depth 1 -ErrorAction SilentlyContinue)) {
    Update-Link $file
  }
}
foreach ($directory in Get-UserDirectories) {
  if (-not $directory -or -not (Test-Path -LiteralPath $directory)) { continue }
  foreach ($file in @(Get-ChildItem -LiteralPath $directory -Filter '*.lnk' -File -Recurse -Depth $UserDepth -ErrorAction SilentlyContinue)) {
    if ((Get-Date) -gt $deadline) { break }
    Update-Link $file
  }
}
Write-Output "retargeted=$changed failed=$failed"
exit 0
