// Regenerates src/features/agent-session/bots/pets/commercial-pets.json from petdex.dev.
//
// Petdex lets a creator declare a licence per pet. Its `commercial=1` search filter returns
// only pets declared CC0, CC BY or CC BY-SA, the licences that allow shipping the artwork in a
// commercial product. The search response does not say which of the three a pet uses, so every
// pet is shown with its creator's credit. This is the creator's declaration on petdex, not a
// verification by Amble. Only metadata is stored; sprite sheets are loaded from petdex's CDN.
//
//   node scripts/update-commercial-pets.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(
  new URL("../src/features/agent-session/bots/pets/commercial-pets.json", import.meta.url),
);
const BASE = "https://petdex.dev/api/pets/search?commercial=1&sort=alpha&includeMeta=0&limit=60";

const pets = [];
let cursor = 0;
for (;;) {
  const response = await fetch(`${BASE}&cursor=${cursor}`);
  if (!response.ok) throw new Error(`petdex search ${response.status}`);
  const page = await response.json();
  for (const pet of page.pets) {
    if (typeof pet.slug !== "string" || typeof pet.spritesheetPath !== "string") continue;
    if (!pet.spritesheetPath.startsWith("https://assets.petdex.dev/")) continue;
    pets.push({
      slug: pet.slug,
      displayName: String(pet.displayName ?? pet.slug),
      creator: String(pet.submittedBy?.name ?? "Unknown"),
      spritesheetUrl: pet.spritesheetPath,
    });
  }
  if (page.nextCursor == null) break;
  cursor = page.nextCursor;
}
pets.sort((a, b) => a.slug.localeCompare(b.slug));
const unique = [...new Map(pets.map((pet) => [pet.slug, pet])).values()];
writeFileSync(
  OUT,
  `${JSON.stringify({ checkedAt: new Date().toISOString().slice(0, 10), source: "https://petdex.dev (commercial=1: CC0, CC BY or CC BY-SA, declared by the creator)", pets: unique }, null, 1)}\n`,
);
console.log(`${unique.length} pets written`);
