import { describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import {
  buildNewAddressResponse,
  buildNewCardResponse,
  buildSavedAddressResponse,
  buildSavedCardResponse,
  parseCheckoutVaultPrompt,
} from "./checkout-vault";

const base = (meta: Record<string, unknown>): AgentPermissionRequest => ({
  id: "checkout-vault:1",
  provider: "claude",
  name: "checkout_card",
  kind: "other",
  title: "Use a card?",
  metadata: { ambleCheckoutVault: meta },
  actions: [
    { id: "submit", label: "Fill", behavior: "allow" },
    { id: "dismiss", label: "Dismiss", behavior: "deny" },
  ],
});

describe("checkout vault prompts", () => {
  it("parses a host card prompt with saved summaries and no secrets", () => {
    const prompt = parseCheckoutVaultPrompt(
      base({
        step: "details",
        kind: "card",
        host: "shop.example.com",
        origin: "https://shop.example.com",
        merchant: "Acme",
        amountUsd: 42,
        savedCards: [
          {
            id: "card-1",
            label: "Personal",
            brand: "Visa",
            holder: "Ada",
            last4: "4242",
            expMonth: 12,
            expYear: 2030,
          },
        ],
        savedAddresses: [],
      }),
    );
    expect(prompt).toMatchObject({
      kind: "card",
      host: "shop.example.com",
      amountUsd: 42,
      savedCards: [expect.objectContaining({ id: "card-1", last4: "4242" })],
    });
    expect(parseCheckoutVaultPrompt(base({ step: "details", kind: "card" }))).toBeNull();
    expect(
      parseCheckoutVaultPrompt(
        base({ step: "details", kind: "address", host: "h", origin: "https://h" }),
      )?.kind,
    ).toBe("address");
  });

  it("builds responses only for complete private details", () => {
    expect(buildSavedCardResponse({ cardId: "card-1", cvv: "123" })).toEqual({
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { cardId: "card-1", cvv: "123" },
    });
    expect(buildSavedCardResponse({ cardId: "card-1", cvv: "12" })).toBeNull();
    expect(
      buildNewCardResponse({
        number: "4242 4242 4242 4242",
        holder: "Ada",
        expMonth: "12",
        expYear: "2030",
        cvv: "123",
        save: true,
      }),
    ).toMatchObject({
      updatedInput: {
        number: "4242424242424242",
        holder: "Ada",
        expMonth: "12",
        expYear: "2030",
        cvv: "123",
        save: true,
      },
    });
    expect(
      buildNewCardResponse({
        number: "4242",
        holder: "Ada",
        expMonth: "12",
        expYear: "2030",
        cvv: "123",
        save: false,
      }),
    ).toBeNull();
    expect(buildSavedAddressResponse({ addressId: "addr-1" })).toMatchObject({
      selectedActionId: "submit",
      updatedInput: { addressId: "addr-1" },
    });
    expect(
      buildNewAddressResponse({
        name: "Ada",
        line1: "12 Way",
        city: "London",
        postalCode: "SW1A 1AA",
        country: "UK",
        save: true,
      }),
    ).toMatchObject({
      updatedInput: {
        name: "Ada",
        line1: "12 Way",
        city: "London",
        postalCode: "SW1A 1AA",
        country: "UK",
        save: true,
      },
    });
    expect(
      buildNewAddressResponse({
        name: "",
        line1: "12 Way",
        city: "London",
        postalCode: "SW1A 1AA",
        country: "UK",
        save: false,
      }),
    ).toBeNull();
  });
});
