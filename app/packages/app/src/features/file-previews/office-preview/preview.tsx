import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { ReaderHeader, ReaderStatusView } from "@/features/file-previews/reader-chrome";
import { readOfficeDocument } from "./read";
import { OfficeReadError, type OfficeDocument } from "./model";
import { OfficeReaderBody } from "./reader-body";
import { officeText } from "./strings";

export interface OfficePreviewProps {
  bytes: Uint8Array;
  fileName: string;
  enabled?: boolean;
}
function sameBytes(a: Uint8Array, b: Uint8Array) {
  return a === b || (a.length === b.length && a.every((byte, i) => byte === b[i]));
}

/** Parent owns authorization and byte lifetime; hiding pauses parsing without resetting navigation. */
export function OfficePreview({ bytes, fileName, enabled = true }: OfficePreviewProps) {
  const [identity, setIdentity] = useState({ bytes, fileName, version: 0 });
  if (identity.fileName !== fileName || !sameBytes(identity.bytes, bytes))
    setIdentity({ bytes, fileName, version: identity.version + 1 });
  return (
    <Reader
      key={identity.version}
      bytes={identity.bytes}
      fileName={identity.fileName}
      enabled={enabled}
    />
  );
}

function Reader({ bytes, fileName, enabled }: Required<OfficePreviewProps>) {
  const { t } = useTranslation();
  const [result, setResult] = useState<OfficeDocument | OfficeReadError | null>(null);
  useEffect(() => {
    if (!enabled || result) return;
    let current = true;
    void readOfficeDocument(bytes, fileName).then(
      (value) => {
        if (current) setResult(value);
        return undefined;
      },
      (error) => {
        if (current)
          setResult(
            error instanceof OfficeReadError ? error : new OfficeReadError("OFFICE_INVALID"),
          );
        return undefined;
      },
    );
    return () => {
      current = false;
    };
  }, [bytes, fileName, enabled, result]);
  const loading = useMemo(() => officeText(t, "office.loading"), [t]);
  if (!result)
    return enabled ? (
      <View style={styles.root}>
        <ReaderHeader format={fileName.split(".").pop()?.toUpperCase()} />
        <ReaderStatusView kind="loading" message={loading} />
      </View>
    ) : (
      <View style={styles.root} />
    );
  if (result instanceof OfficeReadError) {
    const layoutDocument = legacyLayoutOnlyDocument(fileName, result);
    if (layoutDocument)
      return (
        <OfficeReaderBody
          result={layoutDocument}
          readingError={result}
          enabled={enabled}
          bytes={bytes}
        />
      );
    return enabled ? (
      <View style={styles.root}>
        <ReaderHeader format={fileName.split(".").pop()?.toUpperCase()} />
        <ReaderStatusView kind="failed" message={result.message} code={result.code} />
      </View>
    ) : (
      <View style={styles.root} />
    );
  }
  return <OfficeReaderBody result={result} enabled={enabled} bytes={bytes} />;
}

/** Reading support is independent of authored layout; admission denials never take this path. */
function legacyLayoutOnlyDocument(fileName: string, error: OfficeReadError): OfficeDocument | null {
  const format = fileName.split(".").pop()?.toUpperCase();
  if (error.code !== "OFFICE_UNSUPPORTED" || (format !== "DOC" && format !== "PPT")) return null;
  return {
    format,
    presentation: format === "PPT",
    pages: [{ title: "", blocks: [] }],
    limitations: error.message,
  };
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
}));
