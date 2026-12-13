// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { resolveSchedulesScreenBodyState, withoutWaiting } from "./schedules-screen-state";
import type { AggregatedSchedule } from "@/schedules/aggregated-schedules";

describe("resolveSchedulesScreenBodyState", () => {
  it("routes failed loading state to the retry UI instead of the spinner", () => {
    expect(
      resolveSchedulesScreenBodyState({
        loadState: { status: "loading" },
        showLoadError: true,
      }),
    ).toEqual({ kind: "load-error" });
  });
});

describe("schedules the Waiting section already lists", () => {
  const item = (id: string) => ({ id, serverId: "host" }) as AggregatedSchedule;

  it("leaves them out of the table's list", () => {
    const loaded = { status: "loaded" as const, data: [item("a"), item("b")] };
    const rest = withoutWaiting(loaded, new Set(["host:a"]));
    expect(rest.status === "loaded" && rest.data.map((row) => row.id)).toEqual(["b"]);
  });

  it("gives Schedules its own empty state when waiting messages are all there is", () => {
    const loadState = withoutWaiting({ status: "loaded", data: [item("a")] }, new Set(["host:a"]));
    expect(resolveSchedulesScreenBodyState({ loadState, showLoadError: false })).toEqual({
      kind: "empty",
    });
  });

  it("changes nothing before the list loads", () => {
    expect(withoutWaiting({ status: "connecting" }, new Set())).toEqual({ status: "connecting" });
  });
});
