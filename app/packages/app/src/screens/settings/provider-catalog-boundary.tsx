import { Component, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";

/** Keep a catalog/asset render failure inside the dismissible catalog sheet. */
export class ProviderCatalogBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    console.error("[ProviderCatalog] PROVIDER_CATALOG_RENDER_FAILED");
  }

  retry = () => this.setState({ failed: false });

  render() {
    return this.state.failed ? <CatalogRecovery retry={this.retry} /> : this.props.children;
  }
}

function CatalogRecovery({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.card, styles.recovery]} testID="provider-catalog-error">
      <Text accessibilityRole="alert" style={settingsStyles.rowHint}>
        {t("providerCatalog.renderError", {
          defaultValue:
            "The provider catalog could not be displayed. (PROVIDER_CATALOG_RENDER_FAILED)",
        })}
      </Text>
      <Button size="sm" variant="secondary" onPress={retry} testID="provider-catalog-retry">
        {t("common.actions.retry", { defaultValue: "Try again" })}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  recovery: { padding: theme.spacing[3], gap: theme.spacing[3] },
}));
