# Does input sent by a program reach a Windows Security / passkey prompt?
#
# Run it twice, with the person at the computer: once from an ordinary
# PowerShell (expected: no effect), once from an administrator PowerShell.
# It installs nothing, changes no setting and never elevates itself.
#
# The only actions it ever sends are a click on the prompt's Cancel button and
# the Esc key. It never chooses a passkey and never types a PIN or password.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class PromptProbe {
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public int mouseData; public int dwFlags; public int time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort vk; public ushort scan; public int flags; public int time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public int type; public INPUTUNION u; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, uint flags, StringBuilder name, ref int size);
  [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr p, uint access, out IntPtr token);
  [DllImport("advapi32.dll")] static extern bool GetTokenInformation(IntPtr token, int cls, IntPtr buffer, int length, out int needed);
  [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
  [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthority(IntPtr sid, int index);

  public static string Level(uint pid) {
    IntPtr process = OpenProcess(0x1000, false, pid);
    if (process == IntPtr.Zero) return "unreadable";
    IntPtr token, buffer = Marshal.AllocHGlobal(256);
    string level = "unreadable";
    int needed;
    if (OpenProcessToken(process, 8, out token)) {
      if (GetTokenInformation(token, 25, buffer, 256, out needed)) {
        IntPtr sid = Marshal.ReadIntPtr(buffer);
        int count = Marshal.ReadByte(GetSidSubAuthorityCount(sid));
        level = "0x" + Marshal.ReadInt32(GetSidSubAuthority(sid, count - 1)).ToString("X4");
      }
      CloseHandle(token);
    }
    Marshal.FreeHGlobal(buffer);
    CloseHandle(process);
    return level;
  }
  public static string Image(uint pid) {
    IntPtr process = OpenProcess(0x1000, false, pid);
    if (process == IntPtr.Zero) return "";
    var name = new StringBuilder(1024);
    int size = name.Capacity;
    bool ok = QueryFullProcessImageName(process, 0, name, ref size);
    CloseHandle(process);
    return ok ? name.ToString() : "";
  }
  public static bool PointIsOn(IntPtr window, int x, int y) {
    var at = WindowFromPoint(new POINT { X = x, Y = y });
    return at != IntPtr.Zero && GetAncestor(at, 2) == window;
  }
  static string Send(INPUT[] inputs) {
    uint sent = SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
    return "SendInput accepted " + sent + " of " + inputs.Length + " (error " + Marshal.GetLastWin32Error() + ")";
  }
  public static string Click() {
    var down = new INPUT { type = 0 };
    down.u.mi = new MOUSEINPUT { dwFlags = 0x0002 };
    var up = new INPUT { type = 0 };
    up.u.mi = new MOUSEINPUT { dwFlags = 0x0004 };
    return Send(new[] { down, up });
  }
  public static string Escape() {
    var down = new INPUT { type = 1 };
    down.u.ki = new KEYBDINPUT { vk = 0x1B };
    var up = new INPUT { type = 1 };
    up.u.ki = new KEYBDINPUT { vk = 0x1B, flags = 2 };
    return Send(new[] { down, up });
  }
}
"@
[PromptProbe]::SetProcessDPIAware() | Out-Null

$log = Join-Path $env:TEMP ("amble-prompt-probe-{0:yyyyMMdd-HHmmss}.txt" -f (Get-Date))
function Write-Result([string]$text) {
  Write-Host $text
  Add-Content -Path $log -Value $text -Encoding utf8
}

# Waits for a genuine Windows credential prompt that the person has clicked on.
function Wait-Prompt {
  $broker = Join-Path $env:SystemRoot 'System32\CredentialUIBroker.exe'
  $deadline = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $deadline) {
    # A plain $null reaches Windows as an empty title, which matches no prompt.
    $window = [PromptProbe]::FindWindow('Credential Dialog Xaml Host', [NullString]::Value)
    if ($window -ne [IntPtr]::Zero -and [PromptProbe]::IsWindowVisible($window) -and
        [PromptProbe]::GetForegroundWindow() -eq $window) {
      [uint32]$owner = 0
      [PromptProbe]::GetWindowThreadProcessId($window, [ref]$owner) | Out-Null
      if ([PromptProbe]::Image($owner) -ieq $broker) {
        Write-Result "Prompt found. Its level: $([PromptProbe]::Level($owner))"
        return $window
      }
    }
    Start-Sleep -Milliseconds 250
  }
  throw 'No prompt was selected within 3 minutes.'
}

function Test-Closed([IntPtr]$window) {
  for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Milliseconds 250
    if (-not [PromptProbe]::IsWindowVisible($window)) { return $true }
  }
  return $false
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$admin = ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Result "Run as administrator: $admin. This program's level: $([PromptProbe]::Level($PID))"
Write-Result "Windows $([Environment]::OSVersion.Version)"

Write-Host ''
Write-Host 'TEST 1 (mouse). Open a passkey prompt, click once on its blank title area, then take your hands off.'
$window = Wait-Prompt
Start-Sleep -Seconds 3
$root = [System.Windows.Automation.AutomationElement]::FromHandle($window)
$condition = New-Object System.Windows.Automation.PropertyCondition(
  [System.Windows.Automation.AutomationElement]::NameProperty, 'Cancel')
$cancel = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
if ($null -ne $cancel) {
  $box = $cancel.Current.BoundingRectangle
  $x = [int]($box.X + $box.Width / 2)
  $y = [int]($box.Y + $box.Height / 2)
} else {
  # The prompt does not list its buttons to this program. Cancel sits in the footer,
  # which holds nothing else, so a miss lands on blank space.
  $box = $root.Current.BoundingRectangle
  $x = [int]($box.X + $box.Width * 0.73)
  $y = [int]($box.Y + $box.Height * 0.87)
  Write-Result "Cancel is not listed; using its usual place in a $([int]$box.Width)x$([int]$box.Height) prompt."
}
if ($true) {
  if (-not [PromptProbe]::PointIsOn($window, $x, $y)) {
    Write-Result 'MOUSE: not tested, Cancel is covered by another window.'
  } else {
    [PromptProbe]::SetCursorPos($x, $y) | Out-Null
    Write-Result ([PromptProbe]::Click())
    Write-Result "MOUSE: clicked Cancel. Prompt closed: $(Test-Closed $window)"
  }
}

Write-Host ''
Write-Host 'TEST 2 (keyboard). Close that prompt if it is still open, open a new one, click its blank title area, then take your hands off.'
$deadline = (Get-Date).AddMinutes(3)
while ([PromptProbe]::IsWindowVisible($window) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 250 }
$window = Wait-Prompt
Start-Sleep -Seconds 3
if ([PromptProbe]::GetForegroundWindow() -ne $window) {
  Write-Result 'KEYBOARD: not tested, the prompt lost focus.'
} else {
  Write-Result ([PromptProbe]::Escape())
  Write-Result "KEYBOARD: pressed Esc. Prompt closed: $(Test-Closed $window)"
}

Write-Host ''
Write-Host "Done. Results saved to $log"
