// The public entry for bot pets: animated companions for Bots.
// Everything outside this feature imports from here.
export { AnimatedPet } from "./animated-pet";
export { FloatingPetHost, PinnedPetWindow, useReportPinnedPetState } from "./floating-pet-host";
export { usePetPrefsStore } from "./pet-prefs-store";
export { PetCommandCenter } from "./pet-command-center";
export { PetGallery } from "./pet-gallery";
export { PetSettings } from "./pet-settings";
export { togglePetVisibility } from "./pet-visibility";
export { PetOverlayRoot } from "./overlay/pet-overlay-root";
export { canPopOutPet, isPetOverlayWindow } from "./overlay/bridge";
export { petSlugOfChoice } from "./petdex";
export { isPetChoice, removeImportedPet, useCustomPets, usePet } from "./use-pet";
export { PetLibraryHosts } from "./host-pets-sync";
export { petStateForBot, type PetState } from "./pet-sheet";
export {
  BotLookProvider,
  LookPreferenceProvider,
  useBotLook,
  useBotLookSource,
  useLookPreference,
} from "./look/bot-look-context";
export { useHostLookPreference, type LookPreference } from "./look/look-preference";
export { GradientBall } from "./look/gradient-ball";
export {
  BALL_CHOICE_PREFIX,
  BOT_LOOK_IDS,
  ballChoiceId,
  ballSeedColors,
  isBallChoice,
  type BallColors,
  type DrawableBotLookId,
  DEFAULT_BOT_LOOK_ID,
  DRAWABLE_BOT_LOOK_IDS,
  ORB_PALETTE_COUNT,
  ORB_PALETTES,
  orbPaletteIndex,
  parseBallChoice,
  readBotLook,
  resolveBotLookSource,
  type BotLookId,
  type BotLookReading,
  type BotLookSource,
} from "./look/bot-look";
