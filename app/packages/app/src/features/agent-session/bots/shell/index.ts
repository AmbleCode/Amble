// App-shell entry: the pet overlay and its window predicate only. The full Bots
// workspace stays behind the public `@/features/agent-session/bots` entry and its own route.
export { PetOverlayRoot } from "../pets/overlay/pet-overlay-root";
export { isPetOverlayWindow } from "../pets/overlay/bridge";
