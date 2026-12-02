import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  OwnerAccountTransferRequestSchema,
  OwnerAccountTransferResponseSchema,
  TransferEnvelopeSchema,
} from "./owner-account-transfer.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

describe("optional owner account transfer wire", () => {
  it("preserves ordinary account requests and negotiates the new operation separately", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "provider.keys.request",
        requestId: "old",
        operation: "list-accounts",
      }).success,
    ).toBe(true);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "owner.accounts.transfer.request",
        requestId: "new",
        operation: "inspect",
      }).success,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "owner.accounts.transfer.response",
        payload: {
          requestId: "new",
          diagnostic: "OWNER_ACCOUNT_DENIED",
        },
      }).success,
    ).toBe(true);
    // Prior feature objects are additive/stripping. Absence does not grant the new operation.
    const oldFeatures = z.object({ remoteModels: z.boolean().optional() });
    expect(oldFeatures.parse({ remoteModels: true, ownerAccountTransfer: true })).toEqual({
      remoteModels: true,
    });
  });
  it("strictly refuses arbitrary paths/commands, unknown providers and unbounded IDs", () => {
    const base = { type: "owner.accounts.transfer.request", requestId: "r", operation: "inspect" };
    expect(
      OwnerAccountTransferRequestSchema.safeParse({ ...base, file: "auth.json" }).success,
    ).toBe(false);
    expect(
      OwnerAccountTransferRequestSchema.safeParse({ ...base, requestId: "a".repeat(201) }).success,
    ).toBe(false);
    expect(
      OwnerAccountTransferRequestSchema.safeParse({
        ...base,
        operation: "export",
        command: "anything",
      }).success,
    ).toBe(false);
    expect(
      OwnerAccountTransferRequestSchema.safeParse({
        ...base,
        operation: "prepare",
        provider: "other",
      }).success,
    ).toBe(false);
  });
  it("bounds account metadata and uses fixed diagnostic codes", () => {
    const base = {
      type: "owner.accounts.transfer.response",
      payload: { requestId: "r", accounts: [] },
    };
    expect(OwnerAccountTransferResponseSchema.safeParse(base).success).toBe(true);
    expect(
      OwnerAccountTransferResponseSchema.safeParse({
        ...base,
        payload: { requestId: "r", credential: "secret" },
      }).success,
    ).toBe(false);
    expect(
      OwnerAccountTransferResponseSchema.safeParse({
        ...base,
        payload: { requestId: "r", diagnostic: "secret-native-error" },
      }).success,
    ).toBe(false);
    expect(TransferEnvelopeSchema.safeParse({ ciphertext: "a".repeat(100_000) }).success).toBe(
      false,
    );
  });
});
