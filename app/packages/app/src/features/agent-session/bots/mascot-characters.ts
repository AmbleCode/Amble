import blue from "../../../../assets/dots/blue.png";
import mint from "../../../../assets/dots/mint.png";
import orange from "../../../../assets/dots/orange.png";
import purple from "../../../../assets/dots/purple.png";
import officeRose from "../../../../assets/dots/office-rose.png";
import officeTeal from "../../../../assets/dots/office-teal.png";
import officeButter from "../../../../assets/dots/office-butter.png";
import officeLilac from "../../../../assets/dots/office-lilac.png";
import officeCoral from "../../../../assets/dots/office-coral.png";
import officeSky from "../../../../assets/dots/office-sky.png";
import officeSlate from "../../../../assets/dots/office-slate.png";
import officeLime from "../../../../assets/dots/office-lime.png";
import musicRose from "../../../../assets/dots/music-rose.png";
import musicTeal from "../../../../assets/dots/music-teal.png";
import musicButter from "../../../../assets/dots/music-butter.png";
import musicLilac from "../../../../assets/dots/music-lilac.png";
import musicCoral from "../../../../assets/dots/music-coral.png";
import musicSky from "../../../../assets/dots/music-sky.png";
import musicSlate from "../../../../assets/dots/music-slate.png";
import musicLime from "../../../../assets/dots/music-lime.png";
import makerSky from "../../../../assets/dots/maker-sky.png";
import photoTeal from "../../../../assets/dots/photo-teal.png";
import designLilac from "../../../../assets/dots/design-lilac.png";
import chefRose from "../../../../assets/dots/chef-rose.png";
import explorerButter from "../../../../assets/dots/explorer-butter.png";
import vrSky from "../../../../assets/dots/vr-sky.png";
import cozySlate from "../../../../assets/dots/cozy-slate.png";
import tinkerLime from "../../../../assets/dots/tinker-lime.png";
import creatureFox from "../../../../assets/dots/creature-fox.png";
import creatureWizardCat from "../../../../assets/dots/creature-wizard-cat.png";
import creatureForest from "../../../../assets/dots/creature-forest.png";
import creatureWater from "../../../../assets/dots/creature-water.png";
import creatureStone from "../../../../assets/dots/creature-stone.png";
import creatureBlackCat from "../../../../assets/dots/creature-black-cat.png";
import creatureRam from "../../../../assets/dots/creature-ram.png";
import creaturePenguin from "../../../../assets/dots/creature-penguin.png";
import { MASCOT_POOL, COMMON_COUNT, RARE_COUNT, pickMascot } from "./mascot-pick";

// The four MIT-licensed originals (Copyright (c) Atai Barkai) first, then three sets of eight Amble plush characters.
const retainedCommonCharacters = [
  blue,
  mint,
  orange,
  purple,
  officeRose,
  officeTeal,
  officeButter,
  officeLilac,
  officeCoral,
  officeSky,
  officeSlate,
  officeLime,
  musicRose,
  musicTeal,
  musicButter,
  musicLilac,
  musicCoral,
  musicSky,
  musicSlate,
  musicLime,
  makerSky,
  photoTeal,
  designLilac,
  chefRose,
  explorerButter,
  vrSky,
  cozySlate,
  tinkerLime,
];
// Easter egg: these appear for about one Dot in RARE_ODDS.
const retainedRareCharacters = [
  creatureFox,
  creatureWizardCat,
  creatureForest,
  creatureWater,
  creatureStone,
  creatureBlackCat,
  creatureRam,
  creaturePenguin,
];

const commonCharacters =
  MASCOT_POOL === "opendots-only"
    ? retainedCommonCharacters.slice(0, COMMON_COUNT)
    : retainedCommonCharacters;
const rareCharacters = MASCOT_POOL === "opendots-only" ? [] : retainedRareCharacters;

if (commonCharacters.length !== COMMON_COUNT || rareCharacters.length !== RARE_COUNT) {
  throw new Error("Dot mascot lists are out of sync with mascot-pick.ts");
}

const COMMON_IDS = [
  "blue",
  "mint",
  "orange",
  "purple",
  "office-rose",
  "office-teal",
  "office-butter",
  "office-lilac",
  "office-coral",
  "office-sky",
  "office-slate",
  "office-lime",
  "music-rose",
  "music-teal",
  "music-butter",
  "music-lilac",
  "music-coral",
  "music-sky",
  "music-slate",
  "music-lime",
  "maker-sky",
  "photo-teal",
  "design-lilac",
  "chef-rose",
  "explorer-butter",
  "vr-sky",
  "cozy-slate",
  "tinker-lime",
];
const RARE_IDS = [
  "creature-fox",
  "creature-wizard-cat",
  "creature-forest",
  "creature-water",
  "creature-stone",
  "creature-black-cat",
  "creature-ram",
  "creature-penguin",
];

/**
 * Every character a bot can be given, whatever the automatic pool is: the four originals, the
 * Amble plush sets and the creatures. The id is what a bot saves as its chosen icon.
 */
export const MASCOT_CHOICES: readonly { id: string; asset: typeof blue }[] = [
  ...retainedCommonCharacters.map((asset, index) => ({ id: COMMON_IDS[index], asset })),
  ...retainedRareCharacters.map((asset, index) => ({ id: RARE_IDS[index], asset })),
];

/** A saved choice wins; an unknown or missing one falls back to the stable automatic pick. */
export function mascotAssetForIdentity(identity: string, choice?: string) {
  const chosen = choice ? MASCOT_CHOICES.find((entry) => entry.id === choice) : undefined;
  if (chosen) return chosen.asset;
  const { rare, index } = pickMascot(identity);
  return (rare ? rareCharacters : commonCharacters)[index];
}
