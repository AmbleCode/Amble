import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppState, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { AmbleStartupMark } from "@/features/navigation/branding";
import { createAgeAssuranceController } from "./controller";
import { permitsAgeAccess, type AgeAssuranceBridge } from "./contracts";
import { createAgeAssuranceBridge } from "./platform";
import { AgeAssuranceAccessContext, AgeAssuranceBlockedContext } from "./access";

interface AgeAssuranceGateProps {
  children: ReactNode;
  onAccessBlocked?: () => Promise<void>;
}

export function AgeAssuranceGate({ children, onAccessBlocked }: AgeAssuranceGateProps) {
  const bridge = useMemo(createAgeAssuranceBridge, []);
  return bridge ? (
    <RegionalAgeAssuranceGate bridge={bridge} onAccessBlocked={onAccessBlocked}>
      {children}
    </RegionalAgeAssuranceGate>
  ) : (
    <AgeAssuranceAccessContext value={true}>{children}</AgeAssuranceAccessContext>
  );
}

const feedback = {
  "parental-consent-required": [
    "Parent approval needed",
    "Ask your parent or guardian to approve the changes before continuing.",
  ],
  "adult-acknowledgement-required": [
    "Review the changes",
    "Review the significant app changes before continuing.",
  ],
  pending: [
    "Waiting for parent approval",
    "Your request is pending. Check again after your parent or guardian responds.",
  ],
  denied: [
    "Changes not approved",
    "Your parent or guardian did not approve the changes. You can send another request.",
  ],
  "verification-required": [
    "Confirm your age with Apple",
    "Confirm your age in your Apple account settings, then retry the access check.",
  ],
  unavailable: [
    "Access check unavailable",
    "Amble could not complete Apple's access check. Check your Apple account and connection, then retry.",
  ],
} as const;

/** Keep accepted content mounted across foreground checks so drafts and work survive. */
export function RegionalAgeAssuranceGate({
  bridge,
  children,
  onAccessBlocked,
}: AgeAssuranceGateProps & {
  bridge: AgeAssuranceBridge;
}) {
  const controller = useMemo(() => createAgeAssuranceController(bridge), [bridge]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const allowed = permitsAgeAccess(state);
  /** The check ended and did not admit the account. */
  const blocked = !allowed && state !== "checking";
  const [hasOpened, setHasOpened] = useState(false);
  // A render-time latch avoids remounting the person's workspace after a check.
  if (allowed && !hasOpened) setHasOpened(true);
  useEffect(() => {
    controller.start();
    void controller.refresh();
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void controller.refresh();
      else controller.suspend();
    });
    return () => {
      subscription.remove();
      controller.dispose();
    };
  }, [controller]);
  useEffect(() => {
    if (!allowed && state !== "checking" && onAccessBlocked) {
      void onAccessBlocked().catch(() => {
        console.warn("AGE_ASSURANCE_PREVIEW_CLOSE_UNAVAILABLE");
      });
    }
  }, [allowed, state, onAccessBlocked]);
  const message = state in feedback ? feedback[state as keyof typeof feedback] : null;
  const canRequest =
    state === "parental-consent-required" ||
    state === "adult-acknowledgement-required" ||
    state === "denied";
  const request = useCallback(() => {
    void controller.requestConsent();
  }, [controller]);
  const retry = useCallback(() => {
    void controller.refresh();
  }, [controller]);
  let action: ReactNode = null;
  if (canRequest) {
    action = (
      <Button onPress={request}>
        {state === "adult-acknowledgement-required" ? "Review changes" : "Ask parent or guardian"}
      </Button>
    );
  } else if (blocked) {
    action = (
      <>
        <Button onPress={retry}>
          {state === "pending" ? "Check approval" : "Retry access check"}
        </Button>
        {state === "pending" ? (
          <Button variant="secondary" onPress={request}>
            Ask parent again
          </Button>
        ) : null}
      </>
    );
  }
  return (
    <AgeAssuranceAccessContext value={allowed}>
      <AgeAssuranceBlockedContext value={blocked}>
        <View style={styles.root}>
          {hasOpened || allowed ? (
            <View
              style={[styles.root, !allowed && styles.hidden]}
              pointerEvents={allowed ? "auto" : "none"}
              accessibilityElementsHidden={!allowed}
              importantForAccessibility={allowed ? "auto" : "no-hide-descendants"}
              aria-hidden={!allowed}
            >
              {children}
            </View>
          ) : null}
          {state === "checking" ? (
            <View
              style={styles.startup}
              testID="age-assurance-startup"
              accessibilityLabel="Loading Amble"
            >
              <AmbleStartupMark />
            </View>
          ) : null}
          {message ? (
            <View style={styles.notice} accessibilityLiveRegion="polite">
              <Text style={styles.title} accessibilityRole="header">
                {message[0]}
              </Text>
              <Text style={styles.body}>{message[1]}</Text>
              {state === "unavailable" ? (
                <Text style={styles.diagnostic}>AGE_ASSURANCE_UNAVAILABLE</Text>
              ) : null}
              {action}
            </View>
          ) : null}
        </View>
      </AgeAssuranceBlockedContext>
    </AgeAssuranceAccessContext>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1 },
  hidden: { display: "none" },
  startup: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: theme.colors.surface0,
  },
  notice: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[4],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    textAlign: "center",
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
    maxWidth: 480,
  },
  diagnostic: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
