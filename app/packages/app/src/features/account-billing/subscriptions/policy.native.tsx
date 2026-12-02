import { useCallback, useMemo, useState } from "react";
import { Modal, View } from "react-native";
import { WebView } from "react-native-webview";
import { Button } from "@/components/ui/button";
import { StyleSheet } from "react-native-unistyles";
export function SubscriptionPolicy({ url, title }: { url: string; title: string }) {
  const [open, setOpen] = useState(false);
  const source = useMemo(() => ({ uri: url }), [url]);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const allow = useCallback(
    (request: { url: string }) => request.url.split("#")[0] === url.split("#")[0],
    [url],
  );
  return (
    <>
      <Button variant="ghost" onPress={show}>
        {title}
      </Button>
      <Modal visible={open} onRequestClose={close} presentationStyle="pageSheet">
        <View style={styles.container}>
          <Button onPress={close}>Close {title}</Button>
          {open ? (
            <WebView
              source={source}
              onShouldStartLoadWithRequest={allow}
              javaScriptEnabled={false}
              sharedCookiesEnabled={false}
              thirdPartyCookiesEnabled={false}
              incognito
              setSupportMultipleWindows={false}
            />
          ) : null}
        </View>
      </Modal>
    </>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, paddingTop: theme.spacing[6], backgroundColor: theme.colors.background },
}));
