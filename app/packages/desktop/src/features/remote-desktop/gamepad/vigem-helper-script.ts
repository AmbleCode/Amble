/**
 * The Windows helper that talks to the ViGEmBus driver through ViGEmClient.
 *
 * ViGEmClient (MIT, https://github.com/nefarius/ViGEmClient) is NOT vendored or
 * bundled: this file holds only the P/Invoke declarations for its public C API
 * (function names and the 12-byte `XUSB_REPORT` layout, which is the documented
 * Xbox 360 report) and the line loop around them. The person must supply a
 * dynamic `ViGEmClient.dll` built from that project, and install the ViGEmBus
 * driver (BSD-3-Clause, https://github.com/nefarius/ViGEmBus). Both projects
 * are archived upstream. See ../gamepad/README.md.
 *
 * Line protocol, one command per line on stdin (decimal integers):
 *   p PAD                       plug in a virtual Xbox 360 pad
 *   x PAD                       unplug it
 *   u PAD BUTTONS LT RT LX LY RX RY   set the whole pad state
 *   q                           unplug everything and exit
 * and on stdout:
 *   ready                       driver reachable (always the first line)
 *   unavailable dll|bus|api     driver or client missing (then the process exits)
 *   r PAD LARGE SMALL           the game asked for rumble
 * Closing stdin has the same effect as `q`, so a dead parent leaves no pad behind.
 *
 * Written for Windows PowerShell 5.1 (C# 5): no newer syntax.
 */
export const VIGEM_HELPER_CSHARP = String.raw`
using System;
using System.Runtime.InteropServices;

public static class AmbleViGEm {
  [StructLayout(LayoutKind.Sequential)]
  struct Report {
    public ushort Buttons; public byte Lt; public byte Rt;
    public short Lx; public short Ly; public short Rx; public short Ry;
  }
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  delegate void Notify(IntPtr client, IntPtr target, byte large, byte small, byte led, IntPtr user);

  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr LoadLibraryW(string path);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern IntPtr vigem_alloc();
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern void vigem_free(IntPtr client);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern uint vigem_connect(IntPtr client);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern void vigem_disconnect(IntPtr client);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern IntPtr vigem_target_x360_alloc();
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern void vigem_target_free(IntPtr target);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern uint vigem_target_add(IntPtr client, IntPtr target);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern uint vigem_target_remove(IntPtr client, IntPtr target);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern uint vigem_target_x360_update(IntPtr client, IntPtr target, Report report);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)]
  static extern uint vigem_target_x360_register_notification(IntPtr client, IntPtr target, Notify callback, IntPtr user);
  [DllImport("ViGEmClient.dll", CallingConvention = CallingConvention.Cdecl)] static extern void vigem_target_x360_unregister_notification(IntPtr target);

  const uint Ok = 0x20000000;
  const int Pads = 4;
  static readonly object Gate = new object();
  static void Say(string line) { lock (Gate) { Console.Out.WriteLine(line); Console.Out.Flush(); } }

  public static int Run(string dll, bool probe) {
    IntPtr client = IntPtr.Zero;
    IntPtr[] targets = new IntPtr[Pads];
    Notify[] callbacks = new Notify[Pads];
    try {
      if (LoadLibraryW(dll) == IntPtr.Zero) { Say("unavailable dll"); return 1; }
      try { client = vigem_alloc(); } catch (Exception) { Say("unavailable api"); return 1; }
      if (client == IntPtr.Zero) { Say("unavailable api"); return 1; }
      if (vigem_connect(client) != Ok) { Say("unavailable bus"); return 1; }
      Say("ready");
      if (probe) return 0;
      string line;
      while ((line = Console.In.ReadLine()) != null) {
        string[] f = line.Trim().Split(' ');
        if (f.Length == 0 || f[0] == "") continue;
        if (f[0] == "q") break;
        int pad;
        if (f.Length < 2 || !int.TryParse(f[1], out pad) || pad < 0 || pad >= Pads) continue;
        if (f[0] == "p" && targets[pad] == IntPtr.Zero) {
          IntPtr t = vigem_target_x360_alloc();
          if (t == IntPtr.Zero) continue;
          if (vigem_target_add(client, t) != Ok) { vigem_target_free(t); continue; }
          targets[pad] = t;
          int index = pad;
          callbacks[pad] = delegate(IntPtr c, IntPtr tg, byte large, byte small, byte led, IntPtr user) {
            Say("r " + index + " " + large + " " + small);
          };
          vigem_target_x360_register_notification(client, t, callbacks[pad], IntPtr.Zero);
        } else if (f[0] == "x" && targets[pad] != IntPtr.Zero) {
          Unplug(client, targets, callbacks, pad);
        } else if (f[0] == "u" && targets[pad] != IntPtr.Zero && f.Length == 9) {
          Report r = new Report();
          int[] v = new int[7];
          bool good = true;
          for (int i = 0; i < 7; i++) good = good && int.TryParse(f[i + 2], out v[i]);
          if (!good) continue;
          r.Buttons = (ushort)v[0]; r.Lt = (byte)v[1]; r.Rt = (byte)v[2];
          r.Lx = (short)v[3]; r.Ly = (short)v[4]; r.Rx = (short)v[5]; r.Ry = (short)v[6];
          vigem_target_x360_update(client, targets[pad], r);
        }
      }
      return 0;
    } catch (Exception) {
      return 2;
    } finally {
      if (client != IntPtr.Zero) {
        for (int pad = 0; pad < Pads; pad++)
          if (targets[pad] != IntPtr.Zero) Unplug(client, targets, callbacks, pad);
        try { vigem_disconnect(client); vigem_free(client); } catch (Exception) { }
      }
    }
  }

  static void Unplug(IntPtr client, IntPtr[] targets, Notify[] callbacks, int pad) {
    IntPtr t = targets[pad];
    targets[pad] = IntPtr.Zero;
    try {
      Report neutral = new Report();
      vigem_target_x360_update(client, t, neutral);
      vigem_target_x360_unregister_notification(t);
      vigem_target_remove(client, t);
      vigem_target_free(t);
    } catch (Exception) { }
    callbacks[pad] = null;
  }
}
`;

/** The full PowerShell text: compile the helper, then run it. */
export function vigemHelperPowerShell(dllPath: string, probe: boolean): string {
  const quoted = dllPath.replace(/'/g, "''");
  return [
    "$ErrorActionPreference='Stop'",
    `Add-Type -TypeDefinition @'\n${VIGEM_HELPER_CSHARP}\n'@`,
    `exit [AmbleViGEm]::Run('${quoted}', $${probe ? "true" : "false"})`,
  ].join("\n");
}
