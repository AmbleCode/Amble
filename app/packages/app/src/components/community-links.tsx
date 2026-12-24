// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Heart from "lucide-react-native/icons/heart";
import Tag from "lucide-react-native/icons/tag";
import {
  AMBLE_RELEASES_URL,
  AMBLE_COMMUNITY_URL,
  AMBLE_DONATION_URL,
} from "@/features/navigation/branding";
import { Button } from "@/components/ui/button";
import { DiscordIcon } from "@/components/icons/discord-icon";
import { getIsElectron } from "@/constants/platform";
import { openExternalUrl } from "@/utils/open-external-url";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";

function renderDiscordIcon(color: string) {
  return <DiscordIcon color={color} size={14} />;
}

export function CommunityLinks() {
  const handleOpenGitHub = useCallback(() => {
    void openExternalUrl(AMBLE_RELEASES_URL);
  }, []);

  const handleOpenDiscord = useCallback(() => {
    void openExternalUrl(AMBLE_COMMUNITY_URL);
  }, []);

  const handleDonate = useCallback(() => {
    void openExternalUrl(AMBLE_DONATION_URL);
  }, []);

  const showDonate = getIsElectron() && !isMacAppStoreDesktop();
  return (
    <View style={styles.row}>
      {showDonate ? (
        <Button
          variant="ghost"
          size="sm"
          leftIcon={Heart}
          onPress={handleDonate}
          testID="community-links-donate"
          style={styles.link}
        >
          Donate
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        leftIcon={Tag}
        onPress={handleOpenGitHub}
        testID="community-links-releases"
        style={styles.link}
      >
        Releases
      </Button>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={renderDiscordIcon}
        onPress={handleOpenDiscord}
        testID="community-links-discord"
        style={styles.link}
      >
        Discord
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  link: { opacity: 0.75 },
}));
