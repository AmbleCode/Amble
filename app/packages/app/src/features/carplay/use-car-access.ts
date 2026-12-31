import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { createBackgroundAgeProbe } from "@/features/account-billing/age-assurance";

/**
 * In the car the phone is usually locked, and the foreground access gate goes back to "checking"
 * whenever the app is not in front. As for the watch, the silent background check may stand in
 * then: it admits only an account Apple reports as outside the age rules, shows nothing and saves
 * nothing. A refusal by the gate is never overridden.
 */
export function useCarAccess(input: {
  connected: boolean;
  admitted: boolean;
  blocked: boolean;
}): boolean {
  const { connected, admitted, blocked } = input;
  const wanted = connected && !admitted && !blocked;
  const [passed, setPassed] = useState(false);

  useEffect(() => {
    if (!wanted) return undefined;
    let current = 0;
    const probe = createBackgroundAgeProbe();
    const check = () => {
      const attempt = ++current;
      void probe().then((result) => {
        if (attempt === current) setPassed(result);
        return undefined;
      });
    };
    check();
    const appState = AppState.addEventListener("change", check);
    return () => {
      current += 1;
      appState.remove();
      setPassed(false);
    };
  }, [wanted]);

  return !blocked && (admitted || (wanted && passed));
}
