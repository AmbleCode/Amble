import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createFirstLoadWalkthroughOffer,
  FIRST_LOAD_WALKTHROUGH_KEY,
  type FirstLoadWalkthroughOffer,
} from "./first-load";

let offer: FirstLoadWalkthroughOffer | undefined;

/** Construction is lazy; reading/writing starts only on display or explicit guide opening. */
export function getFirstLoadWalkthroughOffer(): FirstLoadWalkthroughOffer {
  offer ??= createFirstLoadWalkthroughOffer({
    read: () => AsyncStorage.getItem(FIRST_LOAD_WALKTHROUGH_KEY),
    markOffered: () => AsyncStorage.setItem(FIRST_LOAD_WALKTHROUGH_KEY, "1"),
  });
  return offer;
}
