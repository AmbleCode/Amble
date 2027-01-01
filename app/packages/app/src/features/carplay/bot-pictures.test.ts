import { describe, expect, it } from "vitest";
import {
  CARPLAY_PET_FRAME,
  carPlayBallColors,
  carPlayPetSource,
  carPlayPictureFileName,
  carPlayPictureFilePrefix,
} from "./bot-pictures";
import { OFFERED_PETS } from "../agent-session/bots/pets/petdex";

describe("CarPlay Bot picture source", () => {
  it("crops the first idle frame, which every sheet layout shares", () => {
    expect(CARPLAY_PET_FRAME).toEqual({
      originX: 0,
      originY: 0,
      width: 192,
      height: 208,
    });
  });

  it("uses a fetched host sheet for an imported Pet and changes key when the sheet changes", () => {
    const first = carPlayPetSource("mypet:jett", {
      jett: { revision: "r1", url: "file:///a.png" },
    });
    const second = carPlayPetSource("mypet:jett", {
      jett: { revision: "r2", url: "file:///b.png" },
    });
    expect(first).toEqual({ key: "mypet:jett:r1", uri: "file:///a.png" });
    expect(second?.key).not.toBe(first?.key);
  });

  it("has no picture for an imported Pet whose sheet has not arrived yet", () => {
    expect(carPlayPetSource("mypet:jett", {})).toBeNull();
  });

  it("uses the catalog sheet for a catalog Pet", () => {
    const pet = OFFERED_PETS[0];
    if (!pet) throw new Error("The catalog has no pets");
    expect(carPlayPetSource(`pet:${pet.slug}`, {})).toEqual({
      key: `pet:${pet.slug}`,
      uri: pet.spritesheetUrl,
    });
  });

  it("has no picture for a ball, a built-in character, an unknown Pet or no choice", () => {
    for (const choice of ["ball:#112233,#445566", "creature-ram", "pet:not-offered", undefined]) {
      expect(carPlayPetSource(choice, {})).toBeNull();
    }
  });
});

describe("CarPlay Bot picture files", () => {
  it("names a new file when the Pet changes and keeps each Bot's files under its own prefix", () => {
    const a = carPlayPictureFileName("bot-1", "mypet:jett:r1");
    const b = carPlayPictureFileName("bot-1", "mypet:jett:r2");
    expect(a).not.toBe(b);
    expect(a.startsWith(carPlayPictureFilePrefix("bot-1"))).toBe(true);
    expect(a.endsWith(".png")).toBe(true);
    expect(
      carPlayPictureFileName("bot-2", "mypet:jett:r1").startsWith(
        carPlayPictureFilePrefix("bot-1"),
      ),
    ).toBe(false);
  });

  it("never lets a Bot id escape the picture folder", () => {
    const name = carPlayPictureFileName("../../etc/passwd", "k");
    expect(name).not.toContain("/");
    expect(name).not.toContain("..");
  });
});

describe("the ball a Bot shows in the car", () => {
  it("keeps the colours the person chose", () => {
    expect(carPlayBallColors("scout", "ball:#112233,#445566")).toEqual(["#112233", "#445566"]);
  });

  it("seeds a Bot without chosen colours, or with a Pet, from its id", () => {
    const seeded = carPlayBallColors("scout", undefined);
    expect(seeded).toHaveLength(3);
    expect(carPlayBallColors("scout", "pet:anything")).toEqual(seeded);
  });
});
