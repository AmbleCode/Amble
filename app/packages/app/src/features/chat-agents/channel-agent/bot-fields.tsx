import { Text, View } from "react-native";

import { SettingsRow } from "@/components/settings";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";

/**
 * ADR-0350: which Bot conversation receives this connection's direct messages, and what that means.
 * The text states the limits the host enforces and the ones it cannot.
 */
export function ChannelBotFields({
  size,
  disabled,
  value,
  display,
  options,
  ownSendersOnly,
  onChange,
  onOwnSendersChange,
}: {
  size: "sm" | "md";
  disabled: boolean;
  value: string | null;
  display: { label: string } | null;
  options: { id: string; value: string; label: string }[];
  ownSendersOnly: boolean;
  onChange: (value: string) => void;
  onOwnSendersChange: (value: boolean) => void;
}) {
  return (
    <View>
      <SelectField
        label="Bot conversation"
        size={size}
        value={value}
        selectedDisplay={display}
        options={options}
        onChange={onChange}
        disabled={disabled}
        placeholder="Select a Bot"
        emptyText="Create a Bot on this computer first"
        searchable
      />
      <Text style={settingsStyles.rowHint}>
        Only direct messages from approved people reach this Bot, in this conversation. It must be
        set to ask before acting, and approvals are answered only in Amble. An approved person can
        still make it do anything it already does without asking, and its answers can repeat
        anything in this conversation, so a conversation made for this is safest.
      </Text>
      <SettingsRow
        label="Every approved person is me"
        hint="Needed when this Bot uses a sign-in that may only answer you. Pairing codes are then off."
        stackOnCompact
      >
        <Switch
          value={ownSendersOnly}
          onValueChange={onOwnSendersChange}
          disabled={disabled}
          accessibilityLabel="Every approved person is me"
        />
      </SettingsRow>
    </View>
  );
}
