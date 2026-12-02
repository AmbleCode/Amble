import { ExtensionDemoView } from "./demo-view";
import React, { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { ChevronLeft } from "lucide-react-native";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { openExternalUrl } from "@/utils/open-external-url";
import { ExtensionMark, PLATFORM_LABELS } from "./identity";
import { extensionFileUrl, extensionSourceUrl, type ExtensionListing } from "./registry";

type LinkVariant = "outline" | "default";

export function RegistryLink({
  label,
  url,
  variant = "outline",
}: {
  label: string;
  url: string;
  variant?: LinkVariant;
}) {
  return <RegistryLinkAction key={url} label={label} url={url} variant={variant} />;
}

function RegistryLinkAction({
  label,
  url,
  variant,
}: {
  label: string;
  url: string;
  variant: LinkVariant;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<"idle" | "opening" | "opened" | "failed">("idle");
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    return () => {
      generation.current += 1;
    };
  }, [url]);
  const open = useCallback(async () => {
    const current = generation.current;
    setStatus("opening");
    try {
      await openExternalUrl(url);
      if (current === generation.current) setStatus("opened");
    } catch {
      if (current === generation.current) setStatus("failed");
    }
  }, [url]);
  return (
    <View style={styles.link}>
      <Button variant={variant} disabled={status === "opening"} onPress={open}>
        {label}
      </Button>
      {status === "opening" ? <Text style={settingsStyles.rowHint}>{t("Opening…")}</Text> : null}
      {status === "opened" ? (
        <Text style={settingsStyles.rowHint}>{t("Opened in browser")}</Text>
      ) : null}
      {status === "failed" ? (
        <Text accessibilityLiveRegion="polite" style={settingsStyles.rowError}>
          {t("Could not open the link. Try again.")} (MARKETPLACE_CATALOG_UNAVAILABLE)
        </Text>
      ) : null}
    </View>
  );
}

export function FactRow({ text, isFirst = false }: { text: string; isFirst?: boolean }) {
  return (
    <View style={[styles.fact, !isFirst && settingsStyles.rowBorder]}>
      <Text style={settingsStyles.rowTitle}>{text}</Text>
    </View>
  );
}

export function NoteRow({ text }: { text: string }) {
  return (
    <View style={[styles.fact, settingsStyles.rowBorder]}>
      <Text style={[settingsStyles.rowHint, styles.flushHint]}>{text}</Text>
    </View>
  );
}

/**
 * Renders the detail as sibling settings sections. The first carries the page's own
 * heading and the catalog's registry notice (children), so retained-listing errors stay visible.
 */
export function ExtensionDetails({
  entry,
  onBack,
  title,
  heading = true,
  showBack = true,
  children,
}: {
  entry: ExtensionListing;
  onBack(): void;
  title: string;
  heading?: boolean;
  /** Off when the list stays beside the detail, so there is nothing to go back to. */
  showBack?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <SettingsSection title={title} heading={heading}>
        {showBack ? (
          <View style={styles.back}>
            <Button variant="ghost" leftIcon={ChevronLeft} onPress={onBack}>
              {t("Back to extensions")}
            </Button>
          </View>
        ) : null}
        {children}
        <View style={settingsStyles.card}>
          <View style={styles.identity}>
            <ExtensionMark name={entry.name} size="lg" />
            <View style={styles.identityText}>
              <Text style={styles.name}>{entry.name}</Text>
              <Text style={settingsStyles.rowHint}>
                {t("Author: {{author}}", { author: entry.author })}
              </Text>
              <Text style={styles.summary}>{entry.summary}</Text>
            </View>
          </View>
        </View>
      </SettingsSection>
      <SettingsSection title={t("extensionDemo.title")}>
        <View style={[settingsStyles.card, styles.install]}>
          <ExtensionDemoView
            demo={null}
            extensionName={entry.name}
            extensionVersion={entry.version}
          />
        </View>
      </SettingsSection>
      <SettingsSection title={t("Compatibility")}>
        <View style={settingsStyles.card}>
          <FactRow isFirst text={t("Version: {{version}}", { version: entry.version })} />
          <FactRow text={t("License: {{license}}", { license: entry.license.id })} />
          <FactRow
            text={t("Tested platforms: {{platforms}}", {
              platforms: entry.compatibility.platforms
                .map((platform) => t(PLATFORM_LABELS[platform]))
                .join(", "),
            })}
          />
          <FactRow
            text={t("Tested Amble versions: {{versions}}", {
              versions: entry.compatibility.testedAmbleVersions.join(", "),
            })}
          />
          <NoteRow
            text={t(
              "These are the author's tested versions. Compatibility with this host has not been verified.",
            )}
          />
        </View>
      </SettingsSection>
      <SettingsSection title={t("Declared access")}>
        <View style={settingsStyles.card}>
          {entry.permissions.map((permission, index) => (
            <FactRow key={permission} isFirst={index === 0} text={permission} />
          ))}
          {!entry.permissions.length ? (
            <FactRow isFirst text={t("No access declared by the author.")} />
          ) : null}
          <NoteRow
            text={t(
              "Access descriptions do not restrict extension privileges. Listing does not grant access to this host.",
            )}
          />
        </View>
      </SettingsSection>
      <SettingsSection title={t("Get this extension")}>
        <View style={settingsStyles.card}>
          <View style={[styles.install, settingsStyles.rowBorder]}>
            <Button variant="outline" disabled>
              {t("Install unavailable")}
            </Button>
            <Text style={[settingsStyles.rowHint, styles.flushHint, styles.installHint]}>
              {t("Community extensions are listed for review. Amble does not install them.")}
            </Text>
          </View>
        </View>
      </SettingsSection>
      <SettingsSection title={t("Source and documents")}>
        <View style={styles.actions}>
          <RegistryLink label={t("View source")} url={extensionSourceUrl(entry)} />
          <RegistryLink
            label={t("Read license")}
            url={extensionFileUrl(entry, entry.license.path)}
          />
          <RegistryLink
            label={t("Compatibility evidence")}
            url={extensionFileUrl(entry, entry.compatibility.evidence)}
          />
          <RegistryLink
            label={t("Setup guide")}
            url={extensionFileUrl(entry, entry.installation)}
          />
          <RegistryLink
            label={t("Security information")}
            url={extensionFileUrl(entry, entry.security)}
          />
        </View>
      </SettingsSection>
      {entry.screenshots.length ? (
        <SettingsSection title={t("Screenshots")}>
          <View style={styles.actions}>
            {entry.screenshots.map((path, index) => (
              <RegistryLink
                key={path}
                label={t("Screenshot {{number}}", { number: index + 1 })}
                url={extensionFileUrl(entry, path)}
              />
            ))}
          </View>
        </SettingsSection>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "flex-start",
  },
  back: { flexDirection: "row" },
  link: { gap: theme.spacing[1], maxWidth: "100%", flexShrink: 1 },
  identity: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  identityText: { flex: 1, minWidth: 0 },
  name: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  summary: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing[2],
  },
  install: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  installHint: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 0 },
  fact: { paddingVertical: theme.spacing[3], paddingHorizontal: theme.spacing[4] },
  flushHint: { marginTop: 0 },
}));
