/** Fixed helper program. Target handles and dimensions enter only through JSON stdin. */
export const WINDOWS_WINDOW_SIZE_HELPER_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class AmbleWindowSize {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct PLACEMENT {
    public int Length, Flags, Show;
    public POINT Min, Max;
    public RECT Normal;
  }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO {
    public int Size;
    public RECT Monitor, Work;
    public int Flags;
  }
  [StructLayout(LayoutKind.Sequential)] public struct MINMAXINFO {
    public POINT Reserved, MaxSize, MaxPosition, MinTrack, MaxTrack;
  }
  public class Reply {
    public string status, code;
    public int width, height;
  }
  class Snapshot {
    public PLACEMENT Placement;
    public RECT Outer, Client;
    public uint Dpi;
    public bool Visible;
  }
  class Target {
    public IntPtr Window;
    public string Marker;
    public uint Pid, Thread;
    public long ProcessStart;
    public Snapshot Original, Applied;
    public bool Changed;
  }
  static readonly Dictionary<string, Target> Targets = new Dictionary<string, Target>();
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", EntryPoint="SetPropW", CharSet=CharSet.Unicode)] static extern bool SetProp(IntPtr window, string name, IntPtr value);
  [DllImport("user32.dll", EntryPoint="GetPropW", CharSet=CharSet.Unicode)] static extern IntPtr GetProp(IntPtr window, string name);
  [DllImport("user32.dll", EntryPoint="RemovePropW", CharSet=CharSet.Unicode)] static extern IntPtr RemoveProp(IntPtr window, string name);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint flags);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out RECT rect);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out RECT rect);
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr window, ref PLACEMENT placement);
  [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr window, ref PLACEMENT placement);
  [DllImport("user32.dll", EntryPoint="GetWindowLongW")] static extern uint GetWindowLong(IntPtr window, int index);
  [DllImport("user32.dll")] static extern IntPtr GetMenu(IntPtr window);
  [DllImport("user32.dll")] static extern bool AdjustWindowRectExForDpi(ref RECT rect, uint style, bool menu, uint exStyle, uint dpi);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
  [DllImport("user32.dll", EntryPoint="GetMonitorInfoW")] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
  [DllImport("user32.dll")] static extern int GetSystemMetricsForDpi(int index, uint dpi);
  [DllImport("user32.dll", EntryPoint="SendMessageTimeoutW")] static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr wp, ref MINMAXINFO info, uint flags, uint timeout, out IntPtr result);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
  [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
  [DllImport("user32.dll", EntryPoint="GetUserObjectInformationW", CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr handle, int index, StringBuilder value, int length, out int needed);

  static Reply Done(string status) { return new Reply { status = status }; }
  static Reply Denied(string code) { return new Reply { status = "denied", code = code }; }
  static bool MayMutateDesktop() {
    // A locked/secure or inactive desktop must fail closed, including before Electron observes it.
    var input = OpenInputDesktop(0, false, 1); // DESKTOP_READOBJECTS; no desktop switching.
    if (input == IntPtr.Zero) return false;
    try {
      var current = GetThreadDesktop(GetCurrentThreadId());
      if (current == IntPtr.Zero) return false;
      var inputName = new StringBuilder(256);
      var currentName = new StringBuilder(256);
      int needed;
      if (!GetUserObjectInformation(input, 2, inputName, inputName.Capacity * 2, out needed) ||
          !GetUserObjectInformation(current, 2, currentName, currentName.Capacity * 2, out needed)) return false;
      return inputName.Length > 0 && String.Equals(inputName.ToString(), currentName.ToString(), StringComparison.OrdinalIgnoreCase);
    } finally { CloseDesktop(input); }
  }
  static long ProcessStart(uint pid) {
    using (var process = Process.GetProcessById(checked((int)pid))) {
      return process.StartTime.ToUniversalTime().Ticks;
    }
  }
  static bool SameProcess(Target target) {
    uint pid;
    return IsWindow(target.Window) &&
      GetWindowThreadProcessId(target.Window, out pid) == target.Thread &&
      pid == target.Pid && ProcessStart(pid) == target.ProcessStart;
  }
  static bool SameIdentity(Target target) {
    // Windows removes window properties on destruction, including same-process HWND reuse.
    return SameProcess(target) && GetProp(target.Window, target.Marker) == new IntPtr(1);
  }
  static void RemoveMarker(Target target) {
    if (GetProp(target.Window, target.Marker) == new IntPtr(1))
      RemoveProp(target.Window, target.Marker);
  }
  static Snapshot Read(Target target) {
    if (!SameIdentity(target)) return null;
    var value = new Snapshot();
    value.Visible = IsWindowVisible(target.Window);
    value.Placement.Length = Marshal.SizeOf(typeof(PLACEMENT));
    value.Dpi = GetDpiForWindow(target.Window);
    if (value.Dpi == 0 || !GetWindowPlacement(target.Window, ref value.Placement) ||
        !GetWindowRect(target.Window, out value.Outer) ||
        !GetClientRect(target.Window, out value.Client) || !SameIdentity(target)) return null;
    return value;
  }
  static bool SameRect(RECT a, RECT b) {
    return a.Left == b.Left && a.Top == b.Top && a.Right == b.Right && a.Bottom == b.Bottom;
  }
  static bool SameState(Snapshot a, Snapshot b) {
    return a != null && b != null && a.Dpi == b.Dpi && a.Visible == b.Visible &&
      SameRect(a.Outer, b.Outer) && SameRect(a.Client, b.Client) &&
      a.Placement.Flags == b.Placement.Flags && a.Placement.Show == b.Placement.Show &&
      a.Placement.Min.X == b.Placement.Min.X && a.Placement.Min.Y == b.Placement.Min.Y &&
      a.Placement.Max.X == b.Placement.Max.X && a.Placement.Max.Y == b.Placement.Max.Y &&
      SameRect(a.Placement.Normal, b.Placement.Normal);
  }
  static Reply Measured(Snapshot value) {
    if (value == null) return Denied("STREAM_UNAVAILABLE");
    int width = (int)Math.Round((value.Client.Right - value.Client.Left) * 96.0 / value.Dpi);
    int height = (int)Math.Round((value.Client.Bottom - value.Client.Top) * 96.0 / value.Dpi);
    if (width <= 0 || height <= 0) return Denied("STREAM_RESIZE_FAILED");
    return new Reply { status = "applied", width = width, height = height };
  }
  static Reply Changed(Target target) {
    target.Changed = true;
    return Denied("STREAM_RESIZE_CHANGED");
  }
  static Reply ReadLimits(Target target, Snapshot before, out MONITORINFO monitor, out MINMAXINFO limits) {
    monitor = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
    limits = new MINMAXINFO();
    if (!GetMonitorInfo(MonitorFromWindow(target.Window, 2), ref monitor))
      return Denied("STREAM_RESIZE_FAILED");
    int workWidth = monitor.Work.Right - monitor.Work.Left;
    int workHeight = monitor.Work.Bottom - monitor.Work.Top;
    if (workWidth <= 0 || workHeight <= 0) return Denied("STREAM_RESIZE_FAILED");
    limits.MinTrack = new POINT { X = GetSystemMetricsForDpi(34, before.Dpi), Y = GetSystemMetricsForDpi(35, before.Dpi) };
    limits.MaxTrack = new POINT { X = workWidth, Y = workHeight };
    limits.MaxSize = new POINT { X = workWidth, Y = workHeight };
    IntPtr messageResult;
    if (SendMessageTimeout(target.Window, 0x24, IntPtr.Zero, ref limits, 3, 500, out messageResult) == IntPtr.Zero)
      return Denied("STREAM_RESIZE_FAILED");
    limits.MaxTrack.X = Math.Min(workWidth, limits.MaxTrack.X > 0 ? limits.MaxTrack.X : workWidth);
    limits.MaxTrack.Y = Math.Min(workHeight, limits.MaxTrack.Y > 0 ? limits.MaxTrack.Y : workHeight);
    if (limits.MinTrack.X > limits.MaxTrack.X || limits.MinTrack.Y > limits.MaxTrack.Y)
      return Denied("STREAM_RESIZE_UNSUPPORTED");
    return Done("ready");
  }

  public static Reply Bind(string session, string windowId) {
    // The controller also validates. This second boundary never accepts a title or screen.
    long handle;
    if (String.IsNullOrEmpty(session) || !Int64.TryParse(windowId, out handle) || handle <= 0)
      return Denied("STREAM_RESIZE_UNSUPPORTED");
    var window = new IntPtr(handle);
    if (!IsWindow(window) || GetAncestor(window, 2) != window)
      return Denied("STREAM_UNAVAILABLE");
    if (Targets.ContainsKey(session)) return Denied("STREAM_RESIZE_BUSY");
    foreach (var existing in Targets.Values)
      if (existing.Window == window) return Denied("STREAM_RESIZE_BUSY");
    uint pid;
    uint thread = GetWindowThreadProcessId(window, out pid);
    if (pid == 0 || thread == 0) return Denied("STREAM_UNAVAILABLE");
    var target = new Target {
      Window = window, Pid = pid, Thread = thread, ProcessStart = ProcessStart(pid),
      Marker = "Amble.WindowSize." + Guid.NewGuid().ToString("N")
    };
    if (!SameProcess(target)) return Denied("STREAM_UNAVAILABLE");
    bool retained = false;
    try {
      if (!SetProp(window, target.Marker, new IntPtr(1))) return Denied("STREAM_RESIZE_UNSUPPORTED");
      if (!SameIdentity(target)) return Denied("STREAM_UNAVAILABLE");
      Targets.Add(session, target);
      retained = true;
      return Done("bound");
    } finally { if (!retained) RemoveMarker(target); }
  }

  public static Reply Resize(string session, int width, int height) {
    Target target;
    if (!Targets.TryGetValue(session, out target)) return Denied("STREAM_REVOKED");
    if (width < 160 || height < 160 || width > 7680 || height > 7680)
      return Denied("STREAM_RESIZE_FAILED");
    if (!MayMutateDesktop()) return Denied("STREAM_INPUT_DENIED");
    var previousContext = SetThreadDpiAwarenessContext(new IntPtr(-4));
    try {
      var before = Read(target);
      if (before == null) return Denied("STREAM_UNAVAILABLE");
      if (target.Changed || (target.Applied != null && !SameState(before, target.Applied)))
        return Changed(target);
      uint style = GetWindowLong(target.Window, -16);
      // Do not force a fixed dialog or an app without a resizable window frame.
      if ((style & 0x00040000) == 0) return Denied("STREAM_RESIZE_UNSUPPORTED");
      MONITORINFO monitor;
      MINMAXINFO limits;
      var limitStatus = ReadLimits(target, before, out monitor, out limits);
      if (limitStatus.status == "denied") return limitStatus;
      var checkedState = Read(target);
      if (checkedState == null) return Denied("STREAM_UNAVAILABLE");
      if (!SameState(checkedState, before)) return Changed(target);
      if (target.Original == null) { target.Original = before; target.Applied = before; }
      bool normalized = false;
      if (before.Visible && before.Placement.Show != 1 && before.Placement.Show != 4 && before.Placement.Show != 8) {
        var normal = before.Placement;
        normal.Show = 4; // SW_SHOWNOACTIVATE: preserve focus on the user's current app.
        normal.Flags = 0;
        if (!MayMutateDesktop()) return Denied("STREAM_INPUT_DENIED");
        if (!SameIdentity(target) || !SetWindowPlacement(target.Window, ref normal))
          return Denied("STREAM_RESIZE_FAILED");
        before = Read(target);
        if (before == null) return Denied("STREAM_UNAVAILABLE");
        target.Applied = before;
        normalized = true;
        // Restoring a maximized window can change its monitor/DPI. Recheck before resizing.
        limitStatus = ReadLimits(target, before, out monitor, out limits);
        if (limitStatus.status == "denied") {
          var restored = RestoreCore(session, true);
          return restored.status == "denied" ? restored : limitStatus;
        }
      }
      var desired = new RECT {
        Right = (int)Math.Min(32768, Math.Round(width * before.Dpi / 96.0)),
        Bottom = (int)Math.Min(32768, Math.Round(height * before.Dpi / 96.0))
      };
      if (!AdjustWindowRectExForDpi(ref desired, style, GetMenu(target.Window) != IntPtr.Zero,
          GetWindowLong(target.Window, -20), before.Dpi)) return Denied("STREAM_RESIZE_FAILED");
      int outerWidth = Math.Min(limits.MaxTrack.X, Math.Max(limits.MinTrack.X, desired.Right - desired.Left));
      int outerHeight = Math.Min(limits.MaxTrack.Y, Math.Max(limits.MinTrack.Y, desired.Bottom - desired.Top));
      int left = Math.Max(monitor.Work.Left, Math.Min(before.Outer.Left, monitor.Work.Right - outerWidth));
      int top = Math.Max(monitor.Work.Top, Math.Min(before.Outer.Top, monitor.Work.Bottom - outerHeight));
      // WM_GETMINMAXINFO may run application code. Recheck both identity and local edits.
      var current = Read(target);
      if (current == null) return Denied("STREAM_UNAVAILABLE");
      if (!SameState(current, before)) return Changed(target);
      if (!MayMutateDesktop()) {
        if (normalized) RestoreCore(session, true);
        return Denied("STREAM_INPUT_DENIED");
      }
      if (!SetWindowPos(target.Window, IntPtr.Zero, left, top, outerWidth, outerHeight, 0x214))
        return Denied("STREAM_RESIZE_FAILED");
      // Apps may impose stricter sizes while handling SetWindowPos. Report their real result.
      var applied = Read(target);
      if (applied == null) return Denied("STREAM_UNAVAILABLE");
      target.Applied = applied;
      return Measured(applied);
    } finally { if (previousContext != IntPtr.Zero) SetThreadDpiAwarenessContext(previousContext); }
  }

  public static Reply Restore(string session) {
    return RestoreCore(session, false);
  }
  static Reply RestoreCore(string session, bool lifecycle) {
    Target target;
    if (!Targets.TryGetValue(session, out target)) return Denied("STREAM_REVOKED");
    if (!lifecycle && !MayMutateDesktop()) return Denied("STREAM_INPUT_DENIED");
    var previousContext = SetThreadDpiAwarenessContext(new IntPtr(-4));
    try {
      var current = Read(target);
      if (current == null) return Denied("STREAM_UNAVAILABLE");
      if (target.Changed) return Denied("STREAM_RESIZE_CHANGED");
      if (target.Original == null) return Measured(current);
      if (!SameState(current, target.Applied)) return Changed(target);
      var original = target.Original.Placement;
      if (!target.Original.Visible) original.Show = 0; // SW_HIDE preserves an originally hidden window.
      if (!lifecycle && !MayMutateDesktop()) return Denied("STREAM_INPUT_DENIED");
      if (!SameIdentity(target) || !SetWindowPlacement(target.Window, ref original))
        return Denied("STREAM_RESIZE_FAILED");
      var restored = Read(target);
      target.Original = null;
      target.Applied = null;
      return Measured(restored);
    } finally { if (previousContext != IntPtr.Zero) SetThreadDpiAwarenessContext(previousContext); }
  }

  public static Reply End(string session) {
    Target target;
    if (!Targets.TryGetValue(session, out target)) return Done("ended");
    try { return RestoreCore(session, true); }
    finally { RemoveMarker(target); Targets.Remove(session); }
  }
  public static void Close() {
    foreach (var session in new List<string>(Targets.Keys)) {
      try { End(session); } catch { Targets.Remove(session); }
    }
  }
}
"@
try {
  while ($null -ne ($line = [Console]::In.ReadLine())) {
    $command = $null
    try {
      $command = $line | ConvertFrom-Json
      $reply = switch ([string]$command.kind) {
        'bind' { [AmbleWindowSize]::Bind([string]$command.sessionId, [string]$command.windowId) }
        'resize' { [AmbleWindowSize]::Resize([string]$command.sessionId, [int]$command.width, [int]$command.height) }
        'restore' { [AmbleWindowSize]::Restore([string]$command.sessionId) }
        'end' { [AmbleWindowSize]::End([string]$command.sessionId) }
        'close' { [AmbleWindowSize]::Close(); @{ status = 'closed' } }
        default { @{ status = 'denied'; code = 'STREAM_RESIZE_FAILED' } }
      }
      $response = @{ id = $command.id; status = $reply.status; code = $reply.code; width = $reply.width; height = $reply.height }
    } catch {
      $response = @{ id = $command.id; status = 'denied'; code = 'STREAM_RESIZE_FAILED' }
    }
    [Console]::Out.WriteLine(($response | ConvertTo-Json -Compress))
    if ($command.kind -eq 'close') { break }
  }
} finally { [AmbleWindowSize]::Close() }
`;
