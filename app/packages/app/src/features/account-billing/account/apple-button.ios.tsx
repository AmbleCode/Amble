import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
const buttonSize = { width: "100%", height: 44 } as const;
const ignorePress = () => {};

export function AppleSignInButton({ disabled, onPress }: { disabled: boolean; onPress(): void }) {
  const [available, setAvailable] = useState(false);
  const accessibilityState = useMemo(() => ({ disabled }), [disabled]);
  useEffect(() => {
    let mounted = true;
    void AppleAuthentication.isAvailableAsync().then(
      (value) => {
        if (mounted) setAvailable(value);
        return value;
      },
      () => {},
    );
    return () => {
      mounted = false;
    };
  }, []);
  if (!available) return null;
  return (
    <View pointerEvents={disabled ? "none" : "auto"} accessibilityState={accessibilityState}>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE}
        cornerRadius={8}
        style={buttonSize}
        accessibilityState={accessibilityState}
        onPress={disabled ? ignorePress : onPress}
      />
    </View>
  );
}
