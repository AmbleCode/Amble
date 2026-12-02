import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { NativeStatusIcon } from "./native-status";
import {
  NativeToolSetupSchema,
  type NativePreviewControlRequest,
  type NativePreviewControlResponse,
  type NativeToolSetup,
} from "@getpaseo/protocol/native-preview-control";

type ManagedPackage = NonNullable<NativeToolSetup["packages"]>[number];
type ManagedJdk = NonNullable<NativeToolSetup["jdk"]>;
const PACKAGE_BADGE: Record<
  ManagedPackage["state"],
  { label: string; variant: StatusBadgeVariant }
> = {
  installed: { label: "Installed", variant: "success" },
  missing: { label: "Not installed", variant: "warning" },
  "acquisition-blocked": { label: "Unavailable", variant: "muted" },
  unsupported: { label: "Not supported", variant: "muted" },
};

export type NativeSetupRequest = (
  action: NativePreviewControlRequest["action"],
) => Promise<NativePreviewControlResponse["payload"]["result"] | undefined>;

export function NativeManagedSetup({ request }: { request: NativeSetupRequest }) {
  const visible = useRetainedPanelActive();
  const [setup, setSetup] = useState<NativeToolSetup>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reviewedPackage, setReviewedPackage] = useState<string>();
  const [reviewedJdk, setReviewedJdk] = useState(false);
  const mounted = useRef(true);
  const version = useRef(0);
  const active = useRef(false);
  const requestRef = useRef(request);
  requestRef.current = request;
  const cancelOwned = useCallback(() => {
    if (active.current) void requestRef.current({ kind: "setup-cancel" }).catch(() => {});
  }, []);
  const dispose = useCallback(() => {
    mounted.current = false;
    version.current++;
    cancelOwned();
  }, [cancelOwned]);
  useEffect(() => {
    mounted.current = true;
    return dispose;
  }, [dispose]);
  const invoke = useCallback(
    async (action: NativePreviewControlRequest["action"]) => {
      const revision = ++version.current;
      setBusy(true);
      setError("");
      if (action.kind === "setup-install" && action.acceptance.accepted) active.current = true;
      try {
        const result = await request(action);
        if (!mounted.current || revision !== version.current) return;
        if (!result?.ok) {
          active.current = false;
          setError(
            result?.code === "NATIVE_TARGET_DENIED"
              ? "Only the host owner can manage Android tools on this computer."
              : "Android tool setup is unavailable on this computer. Recheck the host connection.",
          );
          return;
        }
        const parsed = NativeToolSetupSchema.safeParse(result.setup);
        if (!parsed.success) throw new Error("SETUP_INVALID");
        active.current = parsed.data.status === "downloading";
        setSetup(parsed.data);
      } catch {
        cancelOwned();
        active.current = false;
        if (mounted.current && revision === version.current)
          setError("Android tool setup could not finish. Recheck the host connection and retry.");
      } finally {
        if (mounted.current && revision === version.current) setBusy(false);
      }
    },
    [cancelOwned, request],
  );
  const review = useCallback(() => void invoke({ kind: "setup-inspect" }), [invoke]);
  const cancel = useCallback(() => void invoke({ kind: "setup-cancel" }), [invoke]);
  const decline = useCallback(() => {
    setSetup(undefined);
    setError("License declined. No tools were downloaded.");
  }, []);
  const accept = useCallback(() => {
    if (!setup) return;
    void invoke({
      kind: "setup-install",
      acceptance: {
        artifactId: setup.artifactId,
        version: setup.version,
        sourceUrl: setup.sourceUrl,
        sha256: setup.sha256,
        licenseTextDigest: setup.licenseTextDigest,
        accepted: true,
      },
    });
  }, [invoke, setup]);
  const acceptPackage = useCallback(
    (item: NonNullable<NativeToolSetup["packages"]>[number]) => {
      if (!item.offer) return;
      void invoke({
        kind: "setup-install",
        acceptance: {
          artifactId: item.offer.artifactId,
          version: item.offer.version,
          sourceUrl: item.offer.sourceUrl,
          sha256: item.offer.sha256,
          licenseTextDigest: item.offer.licenseTextDigest,
          accepted: true,
        },
      });
    },
    [invoke],
  );
  const reviewJdk = useCallback(() => setReviewedJdk(true), []);
  const acceptJdk = useCallback(() => {
    const offer = setup?.jdk?.offer;
    if (!offer) return;
    void invoke({
      kind: "setup-install",
      acceptance: {
        artifactId: offer.artifactId,
        version: offer.version,
        sourceUrl: offer.sourceUrl,
        sha256: offer.sha256,
        licenseTextDigest: offer.licenseTextDigest,
        accepted: true,
      },
    });
  }, [invoke, setup]);
  useEffect(() => {
    if (!visible || setup?.status !== "downloading") return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;
    const poll = async () => {
      try {
        const result = await requestRef.current({ kind: "setup-status" });
        if (disposed) return;
        const parsed = result?.ok ? NativeToolSetupSchema.safeParse(result.setup) : undefined;
        if (!parsed?.success) throw new Error("SETUP_UNAVAILABLE");
        active.current = parsed.data.status === "downloading";
        if (!active.current) {
          setSetup(parsed.data);
          return;
        }
        if (++polls >= 1800) throw new Error("SETUP_TIMEOUT");
        timer = setTimeout(() => void poll(), 1000);
      } catch {
        if (disposed) return;
        setError("The setup connection was interrupted. Recheck setup before retrying.");
        active.current = false;
        setSetup(undefined);
        void requestRef.current({ kind: "setup-cancel" }).catch(() => {});
      }
    };
    timer = setTimeout(() => void poll(), 1000);
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
    };
  }, [setup?.status, visible]);
  return (
    <View style={styles.group}>
      <Button
        disabled={busy || setup?.status === "downloading"}
        accessibilityLabel="Review Android command-line tools license"
        onPress={review}
      >
        Review managed command-line tools
      </Button>
      {setup ? (
        <>
          <Text style={styles.text}>
            Android command-line tools {setup.version} · {Math.ceil(setup.bytes / 1048576)} MB
          </Text>
          <Text style={styles.text}>
            This installs Google&apos;s command-line tools in Amble-owned storage after your explicit
            acceptance. The package status below shows the other Android prerequisites.
          </Text>
          <ToolsStatus setup={setup} />
          {setup.status !== "downloading" && setup.status !== "installed" ? (
            <>
              <ScrollView
                style={styles.terms}
                accessibilityLabel="Google Android SDK license terms"
              >
                <Text style={styles.text} selectable>
                  {setup.licenseText}
                </Text>
              </ScrollView>
              <Button
                disabled={busy}
                accessibilityLabel="Accept Google SDK license and install command-line tools"
                onPress={accept}
              >
                Accept terms and install
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                accessibilityLabel="Decline Google SDK license"
                onPress={decline}
              >
                Decline
              </Button>
            </>
          ) : null}
          {setup.status === "downloading" ? (
            <Button
              disabled={busy}
              accessibilityLabel="Cancel Android tools download"
              onPress={cancel}
            >
              Cancel download
            </Button>
          ) : null}
          <Text style={styles.label}>Amble-managed Android SDK packages</Text>
          <Text style={styles.text}>
            Existing Android Studio or system tools are checked in the host readiness list.
          </Text>
          {setup.packages?.map((item) => (
            <ManagedPackageRow
              key={item.id}
              item={item}
              offerable={setup.status !== "downloading"}
              reviewed={reviewedPackage === item.id}
              busy={busy}
              onReview={setReviewedPackage}
              onAccept={acceptPackage}
            />
          )) ?? <Text style={styles.text}>This host does not report SDK package status yet.</Text>}
          <ManagedJdkRow
            jdk={setup.jdk}
            offerable={setup.status !== "downloading"}
            reviewed={reviewedJdk}
            busy={busy}
            onReview={reviewJdk}
            onAccept={acceptJdk}
          />
        </>
      ) : null}
      {error ? <Alert variant="warning" description={error} /> : null}
    </View>
  );
}

function megabytes(bytes: number): number {
  return Math.ceil(bytes / 1048576);
}

const PACKAGE_REASON_TEXT: Partial<Record<NonNullable<ManagedPackage["reason"]>, string>> = {
  "license-review-required":
    "This image has separate Google terms. Amble cannot offer its download until license and archive review finish.",
  "sha256-unavailable": "Download unavailable while the full archive SHA-256 is unverified.",
  "artifact-review-required":
    "Download unavailable until archive layout and processor support are reviewed.",
  "architecture-unverified":
    "Download unavailable until this processor is verified for the archive.",
  "existing-install-conflict":
    "A different installation occupies Amble's tool path. Inspect it on the host before retrying.",
};

export function managedPackageStatusText(item: ManagedPackage): string {
  if (item.state === "installed") return "Installed and verified.";
  const reason = item.reason ? PACKAGE_REASON_TEXT[item.reason] : undefined;
  if (reason) return reason;
  if (item.state === "unsupported") return "No supported archive for this computer.";
  return "Ready for an explicit download after reviewing its terms.";
}

export function managedJdkStatusText(jdk: ManagedJdk | undefined): string {
  if (jdk?.state === "installed") return "Amble-managed JDK installed and verified.";
  if (jdk?.state === "unsupported") return "Amble has no reviewed managed JDK for this processor.";
  if (jdk?.reason === "artifact-conflict")
    return "A different JDK occupies Amble's tool path. Inspect it on the host before retrying.";
  if (jdk?.offer) return "A pinned JDK is available for review and explicit download.";
  return "This host has no managed JDK offer. Check its setup status or use an existing compatible JDK.";
}

function downloadProgressText(setup: NativeToolSetup): string {
  if (!setup.activePackageId) return "Downloading and verifying command-line tools...";
  const received =
    setup.downloadedBytes === undefined ? "" : ` ${megabytes(setup.downloadedBytes)} MB received`;
  return `Downloading and verifying ${setup.activePackageId.replaceAll(";", " · ")}...${received}`;
}

function ToolsStatus({ setup }: { setup: NativeToolSetup }) {
  if (setup.status === "downloading")
    return (
      <View style={styles.progress}>
        <NativeStatusIcon tone="busy" />
        <Text style={styles.text} accessibilityLiveRegion="polite">
          {downloadProgressText(setup)}
        </Text>
      </View>
    );
  if (setup.status === "installed")
    return (
      <Text style={styles.text} accessibilityLiveRegion="polite">
        Command-line tools installed. Check the remaining prerequisites below.
      </Text>
    );
  if (setup.status !== "failed") return null;
  return (
    <Text style={styles.text} accessibilityRole="alert">
      {setup.code === "ANDROID_SETUP_DISK_FULL"
        ? "This computer needs more free disk space before the download can finish. Clear space, then retry."
        : `${setup.code ?? "ANDROID_SETUP_UNAVAILABLE"} · Setup did not finish. Review the license and retry.`}
    </Text>
  );
}

function ManagedPackageRow({
  item,
  offerable,
  reviewed,
  busy,
  onReview,
  onAccept,
}: {
  item: ManagedPackage;
  offerable: boolean;
  reviewed: boolean;
  busy: boolean;
  onReview(id: string): void;
  onAccept(item: ManagedPackage): void;
}) {
  const review = useCallback(() => onReview(item.id), [item.id, onReview]);
  const accept = useCallback(() => onAccept(item), [item, onAccept]);
  const badge = PACKAGE_BADGE[item.state];
  const size = item.bytes === null ? "size unavailable" : `${megabytes(item.bytes)} MB`;
  return (
    <View style={styles.package}>
      <View style={styles.packageHeader}>
        <Text style={styles.packageTitle}>
          {item.id.replaceAll(";", " · ")} · revision {item.revision} · {size}
        </Text>
        <StatusBadge label={badge.label} variant={badge.variant} />
      </View>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {managedPackageStatusText(item)}
      </Text>
      {item.offer && item.state === "missing" && offerable ? (
        <>
          <Button accessibilityLabel={`Review ${item.id} license and download`} onPress={review}>
            Review license and download
          </Button>
          {reviewed ? (
            <>
              <Text style={styles.text}>
                Google license: {item.licenseId}. Download size: {megabytes(item.bytes ?? 0)} MB.
              </Text>
              <ScrollView
                style={styles.terms}
                accessibilityLabel={`${item.id} vendor license terms`}
              >
                <Text style={styles.text} selectable>
                  {item.offer.licenseText}
                </Text>
              </ScrollView>
              <Button
                disabled={busy}
                accessibilityLabel={`Accept ${item.id} terms and install`}
                onPress={accept}
              >
                Accept terms and install
              </Button>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function ManagedJdkRow({
  jdk,
  offerable,
  reviewed,
  busy,
  onReview,
  onAccept,
}: {
  jdk: ManagedJdk | undefined;
  offerable: boolean;
  reviewed: boolean;
  busy: boolean;
  onReview(): void;
  onAccept(): void;
}) {
  const offer = jdk?.state === "missing" && offerable ? jdk.offer : undefined;
  return (
    <View style={styles.package}>
      <View style={styles.packageHeader}>
        <Text style={styles.packageTitle}>Android build JDK · Eclipse Temurin 17</Text>
        {jdk ? (
          <StatusBadge
            label={PACKAGE_BADGE[jdk.state].label}
            variant={PACKAGE_BADGE[jdk.state].variant}
          />
        ) : null}
      </View>
      <Text style={styles.text}>
        An existing compatible system or Android Studio JDK remains usable.
      </Text>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {managedJdkStatusText(jdk)}
      </Text>
      {offer ? (
        <>
          <Button accessibilityLabel="Review Temurin 17 terms and download" onPress={onReview}>
            Review JDK terms and download
          </Button>
          {reviewed ? (
            <>
              <Text style={styles.text}>
                Direct Adoptium download · {megabytes(offer.bytes)} MB · GPLv2 with Classpath
                Exception
              </Text>
              <ScrollView style={styles.terms} accessibilityLabel="Temurin JDK license terms">
                <Text style={styles.text} selectable>
                  {offer.licenseText}
                </Text>
              </ScrollView>
              <Text style={styles.text} selectable>
                Vendor source and notices: {offer.sourceAndNoticesUrl}
              </Text>
              <Button
                disabled={busy}
                accessibilityLabel="Accept Temurin JDK terms and install"
                onPress={onAccept}
              >
                Accept terms and install JDK
              </Button>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { gap: theme.spacing[2] },
  terms: { maxHeight: 240 },
  package: {
    gap: theme.spacing[1],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  packageHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  packageTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  progress: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
