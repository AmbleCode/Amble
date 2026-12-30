import { useCallback, useState, type ComponentProps, type RefObject } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { useUnistyles } from "react-native-unistyles";
import {
  EditingTextInput as TextInput,
  type EditingTextInputHandle,
} from "@/components/ui/text-input";
import { AddressSuggestions } from "./address-suggestions";
import { useAddressField } from "./use-address-field";

/** The browser tab's address field: an address or words to search for, with visited pages. */
export function BrowserAddressBar({
  wrapStyle,
  inputStyle,
  inputRef,
  draft,
  setDraft,
  navigate,
  onFocus,
  profile,
  readOnly,
}: {
  wrapStyle: StyleProp<ViewStyle>;
  inputStyle: ComponentProps<typeof TextInput>["style"];
  inputRef: RefObject<EditingTextInputHandle | null>;
  draft: string;
  setDraft: (value: string) => void;
  navigate: (url: string) => void;
  onFocus: () => void;
  profile: string;
  readOnly: boolean;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const setAnchorNode = useCallback((node: unknown) => {
    setAnchor(node instanceof HTMLElement ? node : null);
  }, []);
  const searchLabel = useCallback(
    (text: string) => t("browserPage.searchWeb", { text, interpolation: { escapeValue: false } }),
    [t],
  );
  const field = useAddressField({ profile, draft, setDraft, navigate, searchLabel });
  return (
    <View ref={setAnchorNode} style={wrapStyle}>
      <TextInput
        accessibilityLabel={t("workspace.browser.controls.browserUrl")}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={field.change}
        onFocus={onFocus}
        onBlur={field.close}
        onKeyPress={field.keyPress}
        onSubmitEditing={field.submit}
        placeholder={t("browserPage.addressPlaceholder")}
        placeholderTextColor={theme.colors.foregroundMuted}
        ref={inputRef}
        style={inputStyle}
        initialValue={draft}
        readOnly={readOnly}
      />
      <AddressSuggestions
        anchor={anchor}
        rows={field.rows}
        active={field.active}
        onOpen={field.open}
      />
    </View>
  );
}
