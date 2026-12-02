import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import { promisify } from "node:util";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createWindowsWindowSizeController,
  type WindowsWindowSizeController,
  type WindowsWindowSizeHelper,
  type WindowsWindowSizeOptions,
} from "./window-size-windows.js";
import { WINDOWS_WINDOW_SIZE_HELPER_SCRIPT } from "./window-size-windows-helper.js";

interface Command {
  id: number;
  kind: string;
  sessionId?: string;
  windowId?: string;
  width?: number;
  height?: number;
}

class Helper extends EventEmitter implements WindowsWindowSizeHelper {
  commands: Command[] = [];
  stdout = new EventEmitter();
  stdin = {
    write: vi.fn((line: string) => {
      const command: Command = JSON.parse(line);
      this.commands.push(command);
      if (command.kind === "close") this.reply(this.commands.length - 1, { status: "closed" });
      if (command.kind === "end") this.reply(this.commands.length - 1, { status: "ended" });
    }),
    end: vi.fn(() => this.emit("exit")),
  };
  kill = vi.fn(() => this.emit("exit"));

  reply(index: number, reply: Record<string, unknown>): void {
    const command = this.commands[index];
    if (!command) throw new Error(`No helper command at index ${index}`);
    this.stdout.emit("data", `${JSON.stringify({ id: command.id, ...reply })}\n`);
  }
}

const controllers: WindowsWindowSizeController[] = [];
const helpers: Helper[] = [];

function fixture(options: WindowsWindowSizeOptions = {}) {
  const helper = new Helper();
  const spawnHelper = vi.fn(() => helper);
  const controller = createWindowsWindowSizeController({
    platform: "win32",
    spawnHelper,
    ...options,
  });
  controllers.push(controller);
  helpers.push(helper);
  return { controller, helper, spawnHelper };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.close();
  for (const helper of helpers.splice(0)) helper.emit("exit");
  vi.useRealTimers();
});

describe("Windows targeted-window sizing", () => {
  test.each([
    "screen:42:0",
    "window:0:0",
    "window:-12:0",
    "window:0012:0",
    "window:12",
    "window:9223372036854775808:0",
    "window:12:0; Write-Output injected",
    "My App",
    "",
  ])("rejects a source without an exact safe HWND: %s", async (source) => {
    const { controller, spawnHelper } = fixture();
    controller.bind("session", source);
    expect(await controller.resize("session", { kind: "resize", width: 360, height: 640 })).toEqual(
      {
        status: "denied",
        code: "STREAM_RESIZE_UNSUPPORTED",
      },
    );
    expect(spawnHelper).not.toHaveBeenCalled();
  });

  test("denies unsupported platforms and unbound sessions without spawning", async () => {
    const mac = fixture({ platform: "darwin" });
    mac.controller.bind("session", "window:42:0");
    expect(await mac.controller.resize("session", { kind: "restore" })).toEqual({
      status: "denied",
      code: "STREAM_RESIZE_UNSUPPORTED",
    });
    expect(mac.spawnHelper).not.toHaveBeenCalled();
    const windows = fixture();
    expect(await windows.controller.resize("missing", { kind: "restore" })).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
    expect(windows.spawnHelper).not.toHaveBeenCalled();
  });

  test("waits for acknowledged identity binding and returns measured dimensions", async () => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    const resize = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    await flush();
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind"]);
    helper.reply(0, { status: "bound" });
    await flush();
    expect(helper.commands[1]).toMatchObject({ kind: "resize", width: 360, height: 640 });
    expect(helper.commands[1]).not.toHaveProperty("windowId");
    helper.reply(1, { status: "applied", width: 420, height: 602 });
    expect(await resize).toEqual({ status: "applied", width: 420, height: 602 });
    const restore = controller.resize("session", { kind: "restore" });
    await flush();
    helper.reply(2, { status: "applied", width: 1000, height: 700 });
    expect(await restore).toEqual({ status: "applied", width: 1000, height: 700 });
  });

  test("never serializes a caller session string into the fixed helper script or target", async () => {
    const { controller, helper } = fixture();
    const session = "session\n'; Stop-Process dangerous; #";
    controller.bind(session, "window:42:0");
    helper.reply(0, { status: "bound" });
    const resize = controller.resize(session, { kind: "resize", width: 360, height: 640 });
    await flush();
    expect(helper.commands).toEqual([
      { id: 2, kind: "bind", sessionId: "window-size-1", windowId: "42" },
      { id: 3, kind: "resize", sessionId: "window-size-1", width: 360, height: 640 },
    ]);
    expect(WINDOWS_WINDOW_SIZE_HELPER_SCRIPT).not.toContain(session);
    helper.reply(1, { status: "applied", width: 360, height: 640 });
    await resize;
  });

  test.each([
    "STREAM_UNAVAILABLE",
    "STREAM_INPUT_DENIED",
    "STREAM_RESIZE_UNSUPPORTED",
    "STREAM_RESIZE_BUSY",
    "STREAM_RESIZE_FAILED",
    "STREAM_RESIZE_CHANGED",
  ])("preserves a native denial: %s", async (code) => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    helper.reply(0, { status: "bound" });
    const resize = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    await flush();
    helper.reply(1, { status: "denied", code });
    expect(await resize).toEqual({ status: "denied", code });
  });

  test("a failed identity bind never dispatches a resize", async () => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    const resize = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    helper.reply(0, { status: "denied", code: "STREAM_UNAVAILABLE" });
    expect(await resize).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind"]);
  });

  test.each(["resize", "restore"] as const)(
    "rechecks a queued %s after bind acknowledgment and permits a later unlock",
    async (kind) => {
      let locked = false;
      const { controller, helper } = fixture({ isHostLocked: () => locked });
      controller.bind("session", "window:42:0");
      const request = kind === "restore" ? { kind } : { kind, width: 360, height: 640 };
      const waiting = controller.resize("session", request);
      locked = true;
      helper.reply(0, { status: "bound" });
      expect(await waiting).toEqual({ status: "denied", code: "STREAM_INPUT_DENIED" });
      expect(helper.commands.map((command) => command.kind)).toEqual(["bind"]);
      locked = false;
      const resumed = controller.resize("session", request);
      await flush();
      helper.reply(1, { status: "applied", width: 360, height: 640 });
      expect(await resumed).toEqual({ status: "applied", width: 360, height: 640 });
    },
  );

  test.each(["resize", "restore"] as const)(
    "denies a %s waiting behind another native operation when the host locks",
    async (kind) => {
      let locked = false;
      const { controller, helper } = fixture({ isHostLocked: () => locked });
      controller.bind("session", "window:42:0");
      helper.reply(0, { status: "bound" });
      const first = controller.resize("session", { kind: "resize", width: 360, height: 640 });
      const request = kind === "restore" ? { kind } : { kind, width: 720, height: 1280 };
      const queued = controller.resize("session", request);
      await flush();
      locked = true;
      helper.reply(1, { status: "applied", width: 360, height: 640 });
      expect(await first).toEqual({ status: "applied", width: 360, height: 640 });
      expect(await queued).toEqual({ status: "denied", code: "STREAM_INPUT_DENIED" });
      expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "resize"]);
    },
  );

  test("a failed lock-state read denies queued mutations without invalidating the helper", async () => {
    const isHostLocked = vi.fn(() => false);
    const { controller, helper } = fixture({ isHostLocked });
    controller.bind("session", "window:42:0");
    const waiting = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    isHostLocked.mockImplementation(() => {
      throw new Error("lock state unavailable");
    });
    helper.reply(0, { status: "bound" });
    expect(await waiting).toEqual({ status: "denied", code: "STREAM_INPUT_DENIED" });
    expect(await controller.resize("session", { kind: "restore" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind"]);
    expect(helper.stdin.end).not.toHaveBeenCalled();
  });

  test.each(["end", "close"] as const)(
    "%s still requests guarded cleanup while locked",
    async (kind) => {
      let locked = false;
      const { controller, helper } = fixture({ isHostLocked: () => locked });
      controller.bind("session", "window:42:0");
      helper.reply(0, { status: "bound" });
      const resize = controller.resize("session", { kind: "resize", width: 360, height: 640 });
      await flush();
      locked = true;
      if (kind === "end") controller.endSession("session");
      else controller.close();
      helper.reply(1, { status: "applied", width: 360, height: 640 });
      expect(await resize).toEqual({ status: "denied", code: "STREAM_REVOKED" });
      expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "resize", kind]);
    },
  );

  test("owns the HWND across source suffixes and releases it after ordered cleanup", async () => {
    const { controller, helper } = fixture();
    controller.bind("first", "window:42:0");
    controller.bind("second", "window:42:8");
    expect(await controller.resize("second", { kind: "restore" })).toEqual({
      status: "denied",
      code: "STREAM_RESIZE_BUSY",
    });
    helper.reply(0, { status: "bound" });
    controller.endSession("first");
    controller.bind("second", "window:42:8");
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "end", "bind"]);
    helper.reply(2, { status: "bound" });
    const resize = controller.resize("second", { kind: "resize", width: 360, height: 640 });
    await flush();
    helper.reply(3, { status: "applied", width: 360, height: 640 });
    expect(await resize).toEqual({ status: "applied", width: 360, height: 640 });
  });

  test("serializes requests and bounds queued commands", async () => {
    const { controller, helper } = fixture({ maxPendingRequests: 2 });
    controller.bind("session", "window:42:0");
    helper.reply(0, { status: "bound" });
    const first = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    const second = controller.resize("session", { kind: "restore" });
    const excess = controller.resize("session", { kind: "resize", width: 720, height: 1280 });
    await flush();
    expect(await excess).toEqual({ status: "denied", code: "STREAM_RESIZE_BUSY" });
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "resize"]);
    helper.reply(1, { status: "applied", width: 360, height: 640 });
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "resize", "restore"]);
    helper.reply(2, { status: "applied", width: 1000, height: 700 });
    expect(await first).toEqual({ status: "applied", width: 360, height: 640 });
    expect(await second).toEqual({ status: "applied", width: 1000, height: 700 });
  });

  test("end cancels a resize waiting for identity binding", async () => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    const resize = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    controller.endSession("session");
    expect(await resize).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    helper.reply(0, { status: "bound" });
    await flush();
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "end"]);
  });

  test("end revokes pending results and removes queued mutations before restoring", async () => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    helper.reply(0, { status: "bound" });
    const first = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    const second = controller.resize("session", { kind: "resize", width: 720, height: 1280 });
    await flush();
    controller.endSession("session");
    expect(await first).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(await second).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    helper.reply(1, { status: "applied", width: 360, height: 640 });
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "resize", "end"]);
  });

  test("rebinding a session cannot revive an old request", async () => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    const old = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    controller.bind("session", "window:99:0");
    helper.reply(0, { status: "bound" });
    expect(await old).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "end", "bind"]);
    expect(helper.commands[2].windowId).toBe("99");
    helper.reply(2, { status: "bound" });
  });

  test("a response timeout denies pending work and disposes a hung helper", async () => {
    vi.useFakeTimers();
    const { controller, helper, spawnHelper } = fixture({
      responseTimeoutMs: 100,
      closeTimeoutMs: 50,
    });
    helper.stdin.end.mockImplementation(() => false);
    controller.bind("session", "window:42:0");
    helper.reply(0, { status: "bound" });
    const resize = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    await flush();
    await vi.advanceTimersByTimeAsync(100);
    expect(await resize).toEqual({ status: "denied", code: "STREAM_RESIZE_FAILED" });
    expect(helper.stdin.end).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(50);
    expect(helper.kill).toHaveBeenCalledOnce();
    expect(await controller.resize("session", { kind: "restore" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(spawnHelper).toHaveBeenCalledOnce();
  });

  test("close cancels queued work and requests guarded restoration before exiting", async () => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    const resize = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    controller.close();
    expect(await resize).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    helper.reply(0, { status: "bound" });
    await flush();
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind", "close"]);
    expect(helper.stdin.end).toHaveBeenCalledOnce();
    expect(helper.kill).not.toHaveBeenCalled();
    controller.bind("later", "window:77:0");
    expect(await controller.resize("later", { kind: "restore" })).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
  });

  test("handles split replies and refuses malformed measured dimensions", async () => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    const serialized = JSON.stringify({ id: helper.commands[0].id, status: "bound" });
    helper.stdout.emit("data", serialized.slice(0, 8));
    helper.stdout.emit("data", serialized.slice(8) + "\n");
    const resize = controller.resize("session", { kind: "resize", width: 360, height: 640 });
    await flush();
    helper.reply(1, { status: "applied", width: 0, height: 640 });
    expect(await resize).toEqual({ status: "denied", code: "STREAM_RESIZE_FAILED" });
    expect(helper.stdin.end).toHaveBeenCalledOnce();
  });

  test("a helper exit or failed pipe write cannot report an applied size", async () => {
    const exited = fixture();
    exited.controller.bind("session", "window:42:0");
    const pending = exited.controller.resize("session", { kind: "restore" });
    exited.helper.emit("exit");
    expect(await pending).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
    const failed = fixture();
    failed.helper.stdin.write.mockImplementation(() => {
      throw new Error("closed pipe");
    });
    failed.controller.bind("session", "window:42:0");
    expect(await failed.controller.resize("session", { kind: "restore" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  test.each([0, -1, 1.5, 159, Number.NaN, Number.POSITIVE_INFINITY, 7681, 16385])(
    "rejects unsafe dimensions before writing: %s",
    async (width) => {
      const { controller, helper } = fixture();
      controller.bind("session", "window:42:0");
      helper.reply(0, { status: "bound" });
      expect(await controller.resize("session", { kind: "resize", width, height: 640 })).toEqual({
        status: "denied",
        code: "STREAM_RESIZE_FAILED",
      });
      expect(helper.commands.map((command) => command.kind)).toEqual(["bind"]);
    },
  );

  test.each([159, 7681])("rejects height outside the protocol bounds: %s", async (height) => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    helper.reply(0, { status: "bound" });
    expect(await controller.resize("session", { kind: "resize", width: 640, height })).toEqual({
      status: "denied",
      code: "STREAM_RESIZE_FAILED",
    });
    expect(helper.commands.map((command) => command.kind)).toEqual(["bind"]);
  });

  test.each([160, 7680])("accepts both inclusive protocol dimension bounds: %s", async (size) => {
    const { controller, helper } = fixture();
    controller.bind("session", "window:42:0");
    helper.reply(0, { status: "bound" });
    const resize = controller.resize("session", { kind: "resize", width: size, height: size });
    await flush();
    expect(helper.commands[1]).toMatchObject({ kind: "resize", width: size, height: size });
    helper.reply(1, { status: "applied", width: size, height: size });
    expect(await resize).toEqual({ status: "applied", width: size, height: size });
  });
});

test.runIf(process.platform === "win32")(
  "native helper resizes only its own hidden window and protects a local change",
  async () => {
    const nativeDefinitions = WINDOWS_WINDOW_SIZE_HELPER_SCRIPT.split("\ntry {\n  while")[0];
    const smoke = String.raw`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing @"
using System;
using System.Runtime.InteropServices;
public static class AmbleWindowSizeSmokeDpi {
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll", EntryPoint="GetPropW", CharSet=CharSet.Unicode)] public static extern IntPtr GetProp(IntPtr window, string name);
  [DllImport("user32.dll", EntryPoint="SetPropW", CharSet=CharSet.Unicode)] public static extern bool SetProp(IntPtr window, string name, IntPtr value);
  [DllImport("user32.dll", EntryPoint="RemovePropW", CharSet=CharSet.Unicode)] public static extern IntPtr RemoveProp(IntPtr window, string name);
  delegate int EnumerateProperty(IntPtr window, IntPtr name, IntPtr value, IntPtr data);
  [DllImport("user32.dll", EntryPoint="EnumPropsExW")] static extern int EnumProps(IntPtr window, EnumerateProperty callback, IntPtr data);
  public static string Marker(IntPtr window) {
    string found = null;
    EnumProps(window, delegate(IntPtr owner, IntPtr name, IntPtr value, IntPtr data) {
      if (name.ToInt64() <= 65535) return 1;
      string property = Marshal.PtrToStringUni(name);
      if (property.StartsWith("Amble.WindowSize.", StringComparison.Ordinal)) found = property;
      return 1;
    }, IntPtr.Zero);
    return found;
  }
}
public class AmbleWindowSizeMinimumForm : System.Windows.Forms.Form {
  public int RequiredWidth, RequiredHeight;
  protected override void WndProc(ref System.Windows.Forms.Message message) {
    base.WndProc(ref message);
    if (message.Msg != 0x24) return;
    if (RequiredWidth > 0) Marshal.WriteInt32(message.LParam, 24, RequiredWidth);
    if (RequiredHeight > 0) Marshal.WriteInt32(message.LParam, 28, RequiredHeight);
  }
}
public static class AmbleInactiveDesktopSmoke {
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
  [DllImport("user32.dll", EntryPoint="CreateDesktopW", CharSet=CharSet.Unicode)] static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr mode, uint flags, uint access, IntPtr security);
  [DllImport("user32.dll")] static extern bool SetThreadDesktop(IntPtr desktop);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
  public static object Resize, Restore, End;
  public static string Error;
  public static bool Closed;
  public static System.Threading.Thread Run(Type helper, string session) {
    var thread = new System.Threading.Thread(delegate() {
      var previous = GetThreadDesktop(GetCurrentThreadId());
      var desktop = IntPtr.Zero;
      try {
        desktop = CreateDesktop("AmbleWindowSizeSmoke-" + Guid.NewGuid().ToString("N"), IntPtr.Zero, IntPtr.Zero, 0, 0x01FF, IntPtr.Zero);
        if (desktop == IntPtr.Zero || !SetThreadDesktop(desktop)) throw new Exception("Could not create isolated test desktop");
        Resize = helper.GetMethod("Resize").Invoke(null, new object[] { session, 450, 400 });
        Restore = helper.GetMethod("Restore").Invoke(null, new object[] { session });
        End = helper.GetMethod("End").Invoke(null, new object[] { session });
        helper.GetMethod("Close").Invoke(null, new object[0]);
      } catch (Exception error) {
        Error = error.ToString();
      } finally {
        if (desktop != IntPtr.Zero) {
          bool returned = SetThreadDesktop(previous);
          Closed = CloseDesktop(desktop) && returned;
        }
      }
    });
    thread.IsBackground = true;
    thread.SetApartmentState(System.Threading.ApartmentState.STA);
    thread.Start();
    return thread;
  }
}
"@
[void][AmbleWindowSizeSmokeDpi]::SetThreadDpiAwarenessContext([IntPtr](-4))
$testForm = New-Object System.Windows.Forms.Form
$minimumForm = New-Object AmbleWindowSizeMinimumForm
try {
  $testForm.ClientSize = New-Object System.Drawing.Size(800, 600)
  $testHandle = $testForm.Handle.ToInt64().ToString()
  $bound = [AmbleWindowSize]::Bind('smoke', $testHandle)
  $markerCreated = $null -ne [AmbleWindowSizeSmokeDpi]::Marker($testForm.Handle)
  $tooSmall = [AmbleWindowSize]::Resize('smoke', 159, 640)
  $tooLarge = [AmbleWindowSize]::Resize('smoke', 640, 7681)
  $original = [AmbleWindowSize]::Restore('smoke')
  $resized = [AmbleWindowSize]::Resize('smoke', 450, 400)
  $restored = [AmbleWindowSize]::Restore('smoke')
  $testForm.MinimumSize = New-Object System.Drawing.Size(600, 400)
  $minimum = [AmbleWindowSize]::Resize('smoke', 160, 160)
  $minimumHonored = $testForm.Width -ge 600 -and $testForm.Height -ge 400
  $clamped = [AmbleWindowSize]::Resize('smoke', 7680, 7680)
  $work = [System.Windows.Forms.Screen]::FromHandle($testForm.Handle).WorkingArea
  $fits = $testForm.Left -ge $work.Left -and $testForm.Top -ge $work.Top -and $testForm.Right -le $work.Right -and $testForm.Bottom -le $work.Bottom
  $testForm.Left = $testForm.Left + 13
  $manualLeft = $testForm.Left
  $changed = [AmbleWindowSize]::Restore('smoke')
  $retry = [AmbleWindowSize]::Resize('smoke', 450, 400)
  [void][AmbleWindowSize]::End('smoke')
  $localPreserved = $testForm.Left -eq $manualLeft
  $markerRemoved = $null -eq [AmbleWindowSizeSmokeDpi]::Marker($testForm.Handle)
  [void][AmbleWindowSize]::Bind('lost-marker', $testHandle)
  $marker = [AmbleWindowSizeSmokeDpi]::Marker($testForm.Handle)
  [void][AmbleWindowSizeSmokeDpi]::RemoveProp($testForm.Handle, $marker)
  $lostMarker = [AmbleWindowSize]::Resize('lost-marker', 450, 400)
  $lostRestore = [AmbleWindowSize]::Restore('lost-marker')
  [void][AmbleWindowSize]::End('lost-marker')
  [void][AmbleWindowSize]::Bind('changed-marker', $testHandle)
  $changedMarker = [AmbleWindowSizeSmokeDpi]::Marker($testForm.Handle)
  [void][AmbleWindowSizeSmokeDpi]::SetProp($testForm.Handle, $changedMarker, [IntPtr]2)
  $foreignMarker = [AmbleWindowSize]::Resize('changed-marker', 450, 400)
  [void][AmbleWindowSize]::End('changed-marker')
  $foreignPreserved = [AmbleWindowSizeSmokeDpi]::GetProp($testForm.Handle, $changedMarker) -eq [IntPtr]2
  [void][AmbleWindowSizeSmokeDpi]::RemoveProp($testForm.Handle, $changedMarker)
  $minimumForm.ClientSize = New-Object System.Drawing.Size(800, 600)
  $minimumWork = [System.Windows.Forms.Screen]::FromHandle($minimumForm.Handle).WorkingArea
  $minimumForm.RequiredWidth = $minimumWork.Width + 100
  $minimumForm.RequiredHeight = $minimumWork.Height + 100
  $minimumBefore = $minimumForm.Bounds
  [void][AmbleWindowSize]::Bind('oversized-minimum', $minimumForm.Handle.ToInt64().ToString())
  $oversizedMinimum = [AmbleWindowSize]::Resize('oversized-minimum', 450, 400)
  [void][AmbleWindowSize]::End('oversized-minimum')
  $minimumPreserved = $minimumForm.Bounds.Equals($minimumBefore)
  $inactiveBefore = $testForm.Bounds
  [void][AmbleWindowSize]::Bind('inactive-end', $testHandle)
  $inactiveSized = [AmbleWindowSize]::Resize('inactive-end', 450, 400)
  $minimumForm.RequiredWidth = 0
  $minimumForm.RequiredHeight = 0
  $inactiveCloseBefore = $minimumForm.Bounds
  [void][AmbleWindowSize]::Bind('inactive-close', $minimumForm.Handle.ToInt64().ToString())
  $inactiveCloseSized = [AmbleWindowSize]::Resize('inactive-close', 450, 400)
  $inactiveThread = [AmbleInactiveDesktopSmoke]::Run([AmbleWindowSize], 'inactive-end')
  $inactiveDeadline = [DateTime]::UtcNow.AddSeconds(5)
  while ($inactiveThread.IsAlive -and [DateTime]::UtcNow -lt $inactiveDeadline) {
    [System.Windows.Forms.Application]::DoEvents()
    [System.Threading.Thread]::Sleep(5)
  }
  if (-not $inactiveThread.Join(0)) { throw 'Isolated desktop smoke exceeded its deadline' }
  $inactiveRestored = $testForm.Bounds.Equals($inactiveBefore)
  $inactiveCloseRestored = $minimumForm.Bounds.Equals($inactiveCloseBefore)
  $rebound = [AmbleWindowSize]::Bind('destroyed', $testHandle)
  $wasHidden = -not $testForm.Visible
  $testForm.Dispose()
  $destroyed = [AmbleWindowSize]::Resize('destroyed', 450, 400)
  @{ bound = $bound; original = $original; resized = $resized; restored = $restored; minimum = $minimum; minimumHonored = $minimumHonored; clamped = $clamped; fits = $fits; changed = $changed; retry = $retry; localPreserved = $localPreserved; rebound = $rebound; destroyed = $destroyed; wasHidden = $wasHidden; markerCreated = $markerCreated; markerRemoved = $markerRemoved; lostMarker = $lostMarker; lostRestore = $lostRestore; foreignMarker = $foreignMarker; foreignPreserved = $foreignPreserved; oversizedMinimum = $oversizedMinimum; minimumPreserved = $minimumPreserved; tooSmall = $tooSmall; tooLarge = $tooLarge; inactiveSized = $inactiveSized; inactiveCloseSized = $inactiveCloseSized; inactiveResize = [AmbleInactiveDesktopSmoke]::Resize; inactiveRestore = [AmbleInactiveDesktopSmoke]::Restore; inactiveEnd = [AmbleInactiveDesktopSmoke]::End; inactiveError = [AmbleInactiveDesktopSmoke]::Error; inactiveClosed = [AmbleInactiveDesktopSmoke]::Closed; inactiveRestored = $inactiveRestored; inactiveCloseRestored = $inactiveCloseRestored } | ConvertTo-Json -Compress -Depth 5
} finally {
  [AmbleWindowSize]::Close()
  $testForm.Dispose()
  $minimumForm.Dispose()
}
`;
    const run = promisify(execFile);
    const { stdout } = await run(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", nativeDefinitions + smoke],
      { windowsHide: true, timeout: 15000, maxBuffer: 65536 },
    );
    const result = JSON.parse(stdout);
    expect(result.bound.status).toBe("bound");
    expect(result.markerCreated).toBe(true);
    expect(result.markerRemoved).toBe(true);
    expect(result.lostMarker).toMatchObject({ status: "denied", code: "STREAM_UNAVAILABLE" });
    expect(result.lostRestore).toMatchObject({ status: "denied", code: "STREAM_UNAVAILABLE" });
    expect(result.foreignMarker).toMatchObject({ status: "denied", code: "STREAM_UNAVAILABLE" });
    expect(result.foreignPreserved).toBe(true);
    expect(result.oversizedMinimum).toMatchObject({
      status: "denied",
      code: "STREAM_RESIZE_UNSUPPORTED",
    });
    expect(result.minimumPreserved).toBe(true);
    expect(result.tooSmall).toMatchObject({ status: "denied", code: "STREAM_RESIZE_FAILED" });
    expect(result.tooLarge).toMatchObject({ status: "denied", code: "STREAM_RESIZE_FAILED" });
    expect(result.inactiveError).toBeNull();
    expect(result.inactiveSized.status).toBe("applied");
    expect(result.inactiveCloseSized.status).toBe("applied");
    expect(result.inactiveResize).toMatchObject({ status: "denied", code: "STREAM_INPUT_DENIED" });
    expect(result.inactiveRestore).toMatchObject({ status: "denied", code: "STREAM_INPUT_DENIED" });
    expect(result.inactiveEnd.status).toBe("applied");
    expect(result.inactiveRestored).toBe(true);
    expect(result.inactiveCloseRestored).toBe(true);
    expect(result.inactiveClosed).toBe(true);
    expect(result.wasHidden).toBe(true);
    expect(result.resized).toMatchObject({ status: "applied", width: 450, height: 400 });
    expect(result.restored).toEqual(result.original);
    expect(result.minimum.status).toBe("applied");
    expect(result.minimumHonored).toBe(true);
    expect(result.clamped.status).toBe("applied");
    expect(result.fits).toBe(true);
    expect(result.changed).toMatchObject({ status: "denied", code: "STREAM_RESIZE_CHANGED" });
    expect(result.retry).toMatchObject({ status: "denied", code: "STREAM_RESIZE_CHANGED" });
    expect(result.localPreserved).toBe(true);
    expect(result.rebound.status).toBe("bound");
    expect(result.destroyed).toMatchObject({ status: "denied", code: "STREAM_UNAVAILABLE" });
  },
  20000,
);
