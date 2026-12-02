// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import Constants from "expo-constants";

/** F-Droid build without proprietary camera or notification dependencies. */
export const isFdroidBuild = Constants.expoConfig?.extra?.fdroidBuild === true;

/** Production-like Android build with local profiling enabled. */
export const isProfileBuild = Constants.expoConfig?.extra?.profileBuild === true;

/** Explicit development package, or a live Metro development session. */
export const isDevelopmentBuild =
  Constants.expoConfig?.extra?.developmentBuild === true ||
  Boolean((globalThis as { __DEV__?: boolean }).__DEV__);
