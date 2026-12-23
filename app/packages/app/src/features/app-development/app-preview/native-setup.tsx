import { useCallback, useMemo, useState } from "react";
import { Linking, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ExternalLink from "lucide-react-native/icons/external-link";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { NativePreviewRequirement } from "@getpaseo/protocol/native-preview-control";
import { NativeManagedSetup, type NativeSetupRequest } from "./native-managed-setup";

const ANDROID_TERMS = "https://developer.android.com/studio/terms";
const XCODE_SETUP =
  "https://developer.apple.com/documentation/xcode/downloading-and-installing-additional-xcode-components";
const WEAR_SETUP = "https://developer.android.com/training/wearables/versions/6/setup";

function vendorSetup(platform: string | undefined) {
  if (platform === "wearos")
    return {
      url: WEAR_SETUP,
      label: "Open Wear OS emulator setup",
      name: "Open Wear OS emulator setup",
    };
  if (platform === "android")
    return {
      url: ANDROID_TERMS,
      label: "Read Google SDK terms",
      name: "Read Google Android SDK terms",
    };
  return {
    url: XCODE_SETUP,
    label: "Open Xcode setup instructions",
    name: "Open Xcode setup instructions",
  };
}

export function NativeSetupGuidance({
  platform,
  requirements,
  request,
}: {
  /** Without a known platform there is no vendor guidance to offer. */
  platform: "android" | "ios" | "watchos" | "wearos" | undefined;
  requirements: NativePreviewRequirement[];
  request?: NativeSetupRequest;
}) {
  const [expanded, setExpanded] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const expansion = useMemo(() => ({ expanded }), [expanded]);
  const vendor = vendorSetup(platform);
  const openVendor = useCallback(() => {
    setLinkFailed(false);
    void Linking.openURL(vendor.url).catch(() => setLinkFailed(true));
  }, [vendor.url]);
  if (!platform || !requirements.some((item) => item.status !== "ready")) return null;
  return (
    <View style={styles.group}>
      <Button
        variant="ghost"
        leftIcon={expanded ? ChevronDown : ChevronRight}
        onPress={toggle}
        accessibilityLabel="Review native preview setup"
        accessibilityState={expansion}
        style={styles.toggle}
      >
        {expanded ? "Hide setup instructions" : "Review setup instructions"}
      </Button>
      {expanded ? (
        <View style={styles.card}>
          <Text style={styles.text}>
            Review the prerequisites on the computer hosting this project, then check readiness
            again.
          </Text>
          {platform === "wearos" ? (
            <>
              <Text style={styles.text}>
                On the computer hosting this project, install Android Studio&apos;s SDK tools and a
                Wear OS system image matching the computer&apos;s CPU. Amble uses the installed
                image and its own watch emulator.
              </Text>
              <Text style={styles.text}>
                The app module must declare android.hardware.type.watch in its main manifest. Choose
                a round or square preview target. Phone pairing, sensors and physical-watch behavior
                need separate testing.
              </Text>
            </>
          ) : null}
          {platform === "android" ? (
            <>
              <Text style={styles.text}>
                Amble can install reviewed Android command-line tools after the host owner accepts
                Google&apos;s SDK terms. The remaining SDK packages are listed below with their
                actual availability.
              </Text>
              <Text style={styles.text}>
                On supported Windows and Mac hosts, reviewed Android SDK packages have managed
                download actions, including the platform, build tools, platform tools, emulator, and
                system image. Existing compatible installations can also be used.
              </Text>
              <Text style={styles.text}>
                Temurin 17 has an owner-approved managed download on supported hosts. Existing
                compatible JDKs, including one installed with Android Studio, remain usable. Amble
                creates its own emulator after the required tools and image are ready.
              </Text>
            </>
          ) : null}
          {platform === "ios" || platform === "watchos" ? (
            <>
              <Text style={styles.text}>
                Use a Mac with full Xcode. Open Xcode once to review Apple&apos;s terms and finish
                installing its required components.
              </Text>
              <Text style={styles.text}>
                In Xcode Settings, install{" "}
                {platform === "watchos"
                  ? "watchOS and iOS Simulator runtimes"
                  : "an iOS Simulator runtime"}
                . In your project&apos;s scheme manager, share the application scheme and select its
                Debug run configuration.
              </Text>
              <Text style={styles.text}>
                Amble builds for the selected simulator with physical-device signing disabled. Xcode
                and simulator runtimes remain Apple-provided.
              </Text>
            </>
          ) : null}
          <Button
            variant="outline"
            leftIcon={ExternalLink}
            style={styles.link}
            accessibilityLabel={vendor.name}
            onPress={openVendor}
          >
            {vendor.label}
          </Button>
          {platform === "android" && request ? <NativeManagedSetup request={request} /> : null}
          {linkFailed ? (
            <Alert
              variant="warning"
              description="The vendor page could not be opened. Check the link from this computer and retry."
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { gap: theme.spacing[2] },
  toggle: { alignSelf: "flex-start" },
  link: { alignSelf: "flex-start", maxWidth: "100%" },
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
