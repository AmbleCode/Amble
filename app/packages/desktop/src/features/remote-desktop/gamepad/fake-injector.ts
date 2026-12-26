import type { GamepadState } from "@getpaseo/protocol/desktop-gamepad-channel";
import type { GamepadInjector } from "./host-link.js";

/** A virtual-pad driver that records what a game would see. For tests only. */
export class FakeGamepadInjector implements GamepadInjector {
  /** Pads currently plugged in, with their last state. */
  readonly pads = new Map<number, GamepadState | null>();
  readonly log: string[] = [];
  closed = false;
  refusePlug = false;
  private rumble: Array<(pad: number, low: number, high: number) => void> = [];

  plug(pad: number): boolean {
    if (this.refusePlug) return false;
    this.pads.set(pad, null);
    this.log.push(`plug ${pad}`);
    return true;
  }
  update(pad: number, state: GamepadState): void {
    if (this.pads.has(pad)) this.pads.set(pad, state);
    this.log.push(`update ${pad} ${state.buttons}`);
  }
  unplug(pad: number): void {
    this.pads.delete(pad);
    this.log.push(`unplug ${pad}`);
  }
  onRumble(listener: (pad: number, low: number, high: number) => void): () => void {
    this.rumble.push(listener);
    return () => {
      this.rumble = this.rumble.filter((entry) => entry !== listener);
    };
  }
  close(): void {
    this.closed = true;
  }
  /** The running game asks for vibration. */
  gameRumbles(pad: number, low: number, high: number): void {
    for (const listener of this.rumble) listener(pad, low, high);
  }
  updates(): number {
    return this.log.filter((line) => line.startsWith("update")).length;
  }
}
