// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { useEffect } from "react";
import { Text, View } from "react-native";
import { registerRootComponent } from "expo";
import * as SplashScreen from "expo-splash-screen";
import { formatStartupError } from "./startup-error";

// This recovery path must not depend on the router, themes, i18n or error storage:
// any of them may be the module that failed before the app root was registered.
export function registerStartupRecovery(step: string, error?: unknown): void {
  const errorDescription = formatStartupError(error);
  function StartupRecovery() {
    useEffect(() => {
      try {
        SplashScreen.hide();
      } catch {
        // A failed splash module must not replace the recovery message.
      }
    }, []);

    return (
      <View
        accessibilityRole="alert"
        onLayout={() => {
          try {
            SplashScreen.hide();
          } catch {
            // Keep the recovery root mounted when the splash module fails.
          }
        }}
        style={{ flex: 1, backgroundColor: "#080808", justifyContent: "center", padding: 24 }}
        testID="startup-recovery"
      >
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "600", marginBottom: 12 }}>
          Amble couldn&apos;t start
        </Text>
        <Text style={{ color: "#ccc", fontSize: 16, lineHeight: 23 }}>
          Close and reopen Amble. If this happens again, share the startup code below with support.
        </Text>
        <Text style={{ color: "#aaa", fontSize: 13, marginTop: 24 }}>
          CLIENT_FATAL_ERROR · {step}
        </Text>
        <Text style={{ color: "#aaa", fontSize: 13, lineHeight: 19, marginTop: 12 }}>
          {errorDescription}
        </Text>
      </View>
    );
  }

  registerRootComponent(StartupRecovery);
}
