import { createContext, useContext } from "react";

// Retained UI remains mounted during Apple rechecks. Non-UI input must observe the gate too.
export const AgeAssuranceAccessContext = createContext(false);
export function useAgeAssuranceAccess(): boolean {
  return useContext(AgeAssuranceAccessContext);
}

// True only after a check ended in a refusal, not while one is running. Work that outlives a
// recheck (such as the watch's last status) uses it to remove what it already shared.
export const AgeAssuranceBlockedContext = createContext(false);
export function useAgeAssuranceBlocked(): boolean {
  return useContext(AgeAssuranceBlockedContext);
}
