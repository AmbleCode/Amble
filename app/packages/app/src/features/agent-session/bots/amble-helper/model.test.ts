import { describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { createDotsRepository } from "../repository";
import { emptyDotsData, readDotsData, type Dot } from "../model";
import { removeDot } from "../actions";
import {
  AMBLE_HELPER_INSTRUCTIONS_LIMIT,
  AMBLE_HELPER_NAME,
  buildAmbleHelperInstructions,
  ensureAmbleHelper,
  findAmbleHelper,
} from "./model";

function memoryStorage() {
  let value: string | null = null;
  return {
    getItem: vi.fn(async () => value),
    setItem: vi.fn(async (_key: string, next: string) => {
      value = next;
    }),
    removeItem: vi.fn(async () => {
      value = null;
    }),
  };
}

const en = () => i18n.getFixedT("en");

describe("Amble Helper instructions", () => {
  it("are built from the shipped help content and fit the Bots instructions limit", () => {
    const instructions = buildAmbleHelperInstructions(en());
    expect(instructions.length).toBeLessThanOrEqual(AMBLE_HELPER_INSTRUCTIONS_LIMIT);
    expect(instructions).toContain("How Amble works");
    expect(instructions).toContain("Connect a computer");
    expect(instructions).toContain("Scan QR code");
    expect(instructions).toContain("Pair device");
    expect(instructions).toContain("In Projects, choose Connect or Add a computer.");
    expect(instructions).toContain("For an invitation, open the supplied link or scan its QR code");
    expect(instructions).toContain("say you don't know");
    expect(instructions).toContain("Do not guess");
  });

  it("answers how to connect a phone from shipped phone-pairing content", () => {
    const instructions = buildAmbleHelperInstructions(en());
    expect(instructions).toContain("App Store");
    expect(instructions).toContain("Google Play");
    expect(instructions).toContain("Connect your phone to this computer");
    expect(instructions).toContain("Scan this QR code with Amble on your phone");
    expect(instructions).toContain("After connecting, choose an allowed project or shared app");
  });

  it.each(["ar", "es", "fr", "ja", "ko", "pt-BR", "ru", "uk", "zh-CN"])(
    "stays within the limit in %s",
    (locale) => {
      const instructions = buildAmbleHelperInstructions(i18n.getFixedT(locale));
      expect(instructions.length).toBeGreaterThan(0);
      expect(instructions.length).toBeLessThanOrEqual(AMBLE_HELPER_INSTRUCTIONS_LIMIT);
    },
  );
});

describe("Amble Helper creation", () => {
  it("finds an existing Helper by name without caring about spacing or case", () => {
    const helper: Dot = { id: "helper", name: "  amble helper ", instructions: "", spaceId: null };
    expect(findAmbleHelper([helper])).toBe(helper);
    expect(
      findAmbleHelper([{ id: "x", name: "Researcher", instructions: "", spaceId: null }]),
    ).toBeNull();
  });

  it("creates nothing on load and only makes one ordinary Bot with no access", async () => {
    const repository = createDotsRepository(memoryStorage());
    await repository.load();
    // Loading the store writes nothing; only the explicit ask makes the Bot.
    expect(repository.getSnapshot().data.dots).toHaveLength(0);

    const first = await ensureAmbleHelper({
      repository,
      translate: en(),
      createId: () => "helper-1",
    });
    expect(first).toEqual({ id: "helper-1", created: true });
    const saved = readDotsData(repository.getSnapshot().data);
    expect(saved.dots).toHaveLength(1);
    expect(saved.dots[0]).toMatchObject({
      id: "helper-1",
      name: AMBLE_HELPER_NAME,
      spaceId: null,
    });
    expect(saved.dots[0]).not.toHaveProperty("policy");
    expect(saved.dots[0]).not.toHaveProperty("computerBinding");
    expect(saved.dots[0]).not.toHaveProperty("authorizedSpaceIds");
    expect(saved.dots[0]?.instructions.length).toBeLessThanOrEqual(AMBLE_HELPER_INSTRUCTIONS_LIMIT);
    expect(saved.dots[0]?.instructions).toContain("Help & support");
  });

  it("opens the same Bot on later clicks and makes a new one after it is deleted", async () => {
    const storage = memoryStorage();
    const repository = createDotsRepository(storage);
    await repository.load();
    let next = 0;
    const createId = () => `helper-${++next}`;

    const first = await ensureAmbleHelper({ repository, translate: en(), createId });
    const again = await ensureAmbleHelper({ repository, translate: en(), createId });
    expect(again).toEqual({ id: first.id, created: false });
    expect(repository.getSnapshot().data.dots).toHaveLength(1);

    expect(repository.change((current) => removeDot(current, first.id))).toBe(true);
    expect(repository.getSnapshot().data.dots).toHaveLength(0);

    const replacement = await ensureAmbleHelper({ repository, translate: en(), createId });
    expect(replacement.created).toBe(true);
    expect(replacement.id).not.toBe(first.id);
    expect(repository.getSnapshot().data.dots.map((dot) => dot.name)).toEqual([AMBLE_HELPER_NAME]);
  });

  const filler = (_: unknown, index: number) => ({
    id: `bot-${index}`,
    name: `Bot ${index}`,
    instructions: "",
    spaceId: null,
  });

  it("refuses to create past the device Bot limit", async () => {
    const repository = createDotsRepository(memoryStorage());
    await repository.load();
    repository.change(() =>
      readDotsData({
        ...emptyDotsData(),
        dots: Array.from({ length: 64 }, filler),
      }),
    );
    await expect(ensureAmbleHelper({ repository, translate: en() })).rejects.toMatchObject({
      code: "NEW_BOT_LIMIT",
    });
  });
});
