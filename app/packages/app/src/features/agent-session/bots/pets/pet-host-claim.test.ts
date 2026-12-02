import { expect, test } from "vitest";
import { createPetHostClaims } from "./pet-host-claim";

test("only the most recently shown view owns the pet", () => {
  const claims = createPetHostClaims();
  const releaseFirst = claims.claim("first");
  expect(claims.owner()).toBe("first");
  const releaseSecond = claims.claim("second");
  expect(claims.owner()).toBe("second");
  releaseSecond();
  expect(claims.owner()).toBe("first");
  releaseFirst();
  expect(claims.owner()).toBeNull();
});

test("releasing a view that does not own the pet leaves the owner in place", () => {
  const claims = createPetHostClaims();
  const releaseFirst = claims.claim("first");
  claims.claim("second");
  releaseFirst();
  expect(claims.owner()).toBe("second");
});
