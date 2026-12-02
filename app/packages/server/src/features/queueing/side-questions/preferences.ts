import { z } from "zod";

export const BusyBehaviorSchema = z.enum(["steer", "queue", "interrupt"]);
export type BusyBehavior = z.infer<typeof BusyBehaviorSchema>;
const Preferences = z.record(z.string().min(1).max(256), BusyBehaviorSchema);

/** Persistence belongs to the host. A missing preference preserves each caller's default. */
export class BusyBehaviorStore {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly ports: {
      read(): Promise<unknown>;
      write(value: Record<string, BusyBehavior>): Promise<void>;
    },
  ) {}
  async get(userId: string): Promise<BusyBehavior | undefined> {
    await this.tail.catch(() => undefined);
    const values = Preferences.parse(await this.ports.read());
    return Object.hasOwn(values, userId) ? values[userId] : undefined;
  }
  set(
    userId: string,
    behavior: BusyBehavior | undefined,
    assertCurrent: () => Promise<void>,
  ): Promise<void> {
    if (
      !userId ||
      userId.length > 256 ||
      ["__proto__", "constructor", "prototype"].includes(userId)
    )
      return Promise.reject(new Error("BUSY_BEHAVIOR_INVALID"));
    const operation = this.tail
      .catch(() => undefined)
      .then(async () => {
        await assertCurrent();
        const values = Preferences.parse(await this.ports.read());
        if (behavior === undefined) delete values[userId];
        else values[userId] = BusyBehaviorSchema.parse(behavior);
        await assertCurrent();
        await this.ports.write(values);
        await assertCurrent();
        return undefined;
      });
    this.tail = operation;
    return operation;
  }
}
