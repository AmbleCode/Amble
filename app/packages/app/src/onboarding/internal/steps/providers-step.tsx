// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { View } from "react-native";
import { AgentSoftwareSection } from "@/screens/settings/providers-section";
import { SETUP_CARD_FRAME } from "../setup-card";

// A provider sheet covers the setup card and reads as a page of setup.
const SHEET_FRAME = { ...SETUP_CARD_FRAME, returns: true };

export function ProvidersStep({ serverId }: { serverId: string }) {
  return (
    <View>
      <AgentSoftwareSection serverId={serverId} sheetFrame={SHEET_FRAME} />
    </View>
  );
}
