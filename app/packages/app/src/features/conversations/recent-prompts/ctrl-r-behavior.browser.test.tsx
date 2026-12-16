import { afterEach, describe, expect, it, vi } from "vitest";
import { darkTheme } from "@/styles/theme";
import { resetCtrlRReservationForTest } from "@/desktop/ctrl-r-reservation";
import { TerminalEmulatorRuntime } from "@/terminal/runtime/terminal-emulator-runtime";

describe("Ctrl+R terminal and reload behavior", () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    resetCtrlRReservationForTest();
    delete (window as { ambleDesktop?: unknown }).ambleDesktop;
  });

  it("passes Ctrl+R to a focused terminal without breaking reload outside inputs", () => {
    const setReserveCtrlR = vi.fn().mockResolvedValue(undefined);
    (window as { ambleDesktop?: unknown }).ambleDesktop = { menu: { setReserveCtrlR } };

    // Outside any focused composer or terminal, Ctrl+R is not cancelled so browser reload works.
    const pageCtrlR = new KeyboardEvent("keydown", {
      key: "r",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(pageCtrlR);
    expect(pageCtrlR.defaultPrevented).toBe(false);
    expect(setReserveCtrlR).not.toHaveBeenCalled();

    const root = document.createElement("div");
    root.style.width = "600px";
    root.style.height = "300px";
    const host = document.createElement("div");
    host.style.width = "600px";
    host.style.height = "300px";
    root.appendChild(host);
    document.body.appendChild(root);

    const onInput = vi.fn();
    const runtime = new TerminalEmulatorRuntime({ isMac: false });
    runtime.setCallbacks({ callbacks: { onInput } });
    runtime.mount({
      root,
      host,
      scrollback: 100,
      theme: {
        background: darkTheme.colors.surface0,
        foreground: darkTheme.colors.foreground,
      },
    });
    cleanups.push(() => {
      runtime.unmount();
      root.remove();
    });

    const textarea = host.querySelector("textarea");
    expect(textarea).toBeInstanceOf(HTMLTextAreaElement);
    textarea!.focus();

    expect(setReserveCtrlR).toHaveBeenCalledWith(true);

    const terminalCtrlR = new KeyboardEvent("keydown", {
      key: "r",
      code: "KeyR",
      keyCode: 82,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    textarea!.dispatchEvent(terminalCtrlR);

    expect(terminalCtrlR.defaultPrevented).toBe(true);
    expect(onInput).toHaveBeenCalledWith("\x12");

    textarea!.blur();
    expect(setReserveCtrlR).toHaveBeenLastCalledWith(false);
  });
});
