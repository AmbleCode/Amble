import { StyleSheet } from "react-native-unistyles";

export const phonePairingStyles = StyleSheet.create((theme) => ({
  body: { gap: 14, width: "100%" },
  center: { alignItems: "center", gap: 14 },
  text: { color: theme.colors.foregroundMuted, fontSize: 14, lineHeight: 21, textAlign: "center" },
  error: { color: theme.colors.destructive, fontSize: 13, lineHeight: 20, textAlign: "center" },
  input: {
    minHeight: 48,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface1,
  },
  button: { minHeight: 44 },
  primary: {
    minHeight: 48,
    backgroundColor: theme.colors.foreground,
    borderColor: theme.colors.foreground,
  },
  primaryText: { color: theme.colors.surface0 },
  qr: { alignSelf: "center", width: 220 },
  camera: { width: "100%", height: 240, borderRadius: 12, overflow: "hidden" },
  code: { color: theme.colors.foreground, fontSize: 28, letterSpacing: 5, textAlign: "center" },
}));
