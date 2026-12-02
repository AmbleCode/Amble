import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { OwnerAccountTransferHost } from "./host.js";

const key = "k".repeat(59) + "=";
const inputs = [
  { operation: "inspect" },
  {
    operation: "prepare",
    source: { computerId: "x", signingKey: key },
    sourceAccountId: "codex",
    provider: "codex",
    localOnly: true,
  },
  { operation: "export" },
  { operation: "import" },
  { operation: "reconcile", transferId: randomUUID() },
  { operation: "receipt", transferId: randomUUID() },
] as const;

function session(owner = true, transport: "local" | "relay" | null = "local") {
  return new OwnerAccountTransferHost().session(
    () => {
      if (!owner) throw new Error("revoked");
    },
    () => transport,
  );
}
it.each(inputs)("$operation is retired and returns only a fixed diagnostic", async (input) => {
  expect(await session().execute(input as never)).toEqual({
    diagnostic: "SUBSCRIPTION_TRANSFER_RETIRED",
  });
});
it("cancel stays harmless", async () => {
  expect(await session().execute({ operation: "cancel", transferId: randomUUID() })).toEqual({
    cancelled: true,
  });
});
it.each([
  ["a non-Owner", session(false)],
  ["a disconnected transport", session(true, null)],
])("refuses %s before the retirement diagnostic", async (_name, denied) => {
  expect(
    (await denied.execute({ operation: "reconcile", transferId: randomUUID() })).diagnostic,
  ).toBe("OWNER_ACCOUNT_DENIED");
});
it("refuses everything after dispose", async () => {
  const s = session();
  s.dispose();
  expect((await s.execute({ operation: "inspect" })).diagnostic).toBe("OWNER_ACCOUNT_DENIED");
});
