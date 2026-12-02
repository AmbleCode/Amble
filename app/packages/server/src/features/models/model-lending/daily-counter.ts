import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";

const counterSchema = z
  .object({
    version: z.literal(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    counts: z.record(z.string().min(1), z.number().int().nonnegative()),
  })
  .strict();
type CounterState = z.infer<typeof counterSchema>;

export class ModelLendingDailyCounter {
  private readonly file: string;
  private state: CounterState | undefined;

  constructor(
    paseoHome: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.file = path.join(paseoHome, "model-lending-daily.json");
    try {
      this.state = counterSchema.parse(JSON.parse(readFileSync(this.file, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  private today(): string {
    const now = this.now();
    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
  }

  count(principalId: string): number {
    return this.state?.date === this.today() ? (this.state.counts[principalId] ?? 0) : 0;
  }

  increment(principalId: string): void {
    const date = this.today();
    const counts = this.state?.date === date ? { ...this.state.counts } : {};
    counts[principalId] = (counts[principalId] ?? 0) + 1;
    const next: CounterState = { version: 1, date, counts };
    writePrivateFileAtomicSync(this.file, JSON.stringify(next));
    this.state = next;
  }
}
