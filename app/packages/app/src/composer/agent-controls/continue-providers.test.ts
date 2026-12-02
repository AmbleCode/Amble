import { expect, test } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { withContinueProviders } from "./utils";

function entry(provider: string, label: string, status: "ready" | "unavailable" = "ready") {
  return {
    provider,
    label,
    status,
    enabled: true,
    models: [{ provider, id: `${provider}-model`, label: `${label} model` }],
    ...(status === "unavailable" ? { error: "Add a connection to Amble Routing first." } : {}),
  } as unknown as ProviderSnapshotEntry;
}

test("a running chat can move onto Amble Routing like any other provider", () => {
  const inPlace = withContinueProviders(
    [],
    [entry("claude", "Claude"), entry("amble-routing", "Amble Routing")],
  );
  expect(inPlace.map((provider) => provider.id)).toEqual(["claude", "amble-routing"]);
});

test("Amble Routing that cannot run is listed with its reason, not as a selectable model", () => {
  const providers = withContinueProviders(
    [],
    [entry("amble-routing", "Amble Routing", "unavailable")],
  );
  const routing = providers.find((provider) => provider.id === "amble-routing");
  expect(routing?.modelSelection.kind).toBe("error");
});
