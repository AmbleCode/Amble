import { Text, View } from "react-native";
import type { GitToolsLfsFileDetails, GitToolsLfsPointer } from "@getpaseo/protocol/git-tools";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

const contentLabels = {
  ordinary: "Ordinary content",
  "pointer-like": "Pointer-like content without an index LFS attribute",
  pointer: "LFS pointer content",
  hydrated: "Content verified against the index LFS object",
  modified: "Content differs from the index LFS object",
  missing: "LFS working content is missing",
  unverified: "LFS content identity is unverified",
} as const;
const attributeLabels = {
  lfs: "LFS filter",
  set: "Attribute set",
  unset: "Attribute unset",
  unspecified: "Attribute unspecified",
  other: "Other filter",
} as const;
const pointerReasons = {
  incomplete: "Incomplete pointer",
  oversized: "Pointer exceeds the read limit",
  encoding: "Unsupported pointer encoding",
  syntax: "Invalid pointer syntax",
  version: "Unsupported pointer version",
  hash: "Invalid pointer object hash",
  size: "Invalid pointer content size",
  extension: "Unsupported pointer extension",
} as const;

function LfsPointer({ pointer }: { pointer: GitToolsLfsPointer }) {
  const copy = useGitToolsCopy();
  if (pointer.kind === "empty") return <Text style={styles.muted}>{copy("Empty content")}</Text>;
  if (pointer.kind === "not-pointer")
    return <Text style={styles.muted}>{copy("Not an LFS pointer")}</Text>;
  if (pointer.kind === "unverified-pointer")
    return <Text style={styles.muted}>{copy(pointerReasons[pointer.reason])}</Text>;
  return (
    <View style={styles.rowBody}>
      <Text style={styles.mono}>{copy("LFS object SHA-256: {{oid}}", { oid: pointer.oid })}</Text>
      <Text style={styles.text}>
        {copy("Expected content size: {{bytes}} bytes", { bytes: pointer.size })}
      </Text>
      <Text style={styles.muted}>
        {copy(pointer.canonical ? "Canonical pointer" : "Noncanonical pointer")}
      </Text>
      {pointer.extensions.map((extension) => (
        <Text key={extension.key} style={styles.mono}>
          {copy("Pointer extension {{name}}: {{oid}}", { name: extension.key, oid: extension.oid })}
        </Text>
      ))}
    </View>
  );
}

function LfsIndex({ index }: { index: GitToolsLfsFileDetails["index"] }) {
  const copy = useGitToolsCopy();
  if (index.kind === "absent") return <Text style={styles.muted}>{copy("No index entry")}</Text>;
  if (index.kind === "conflicted")
    return <Text style={styles.muted}>{copy("Unmerged index entries")}</Text>;
  return (
    <>
      <Text style={styles.mono}>{copy("Index object: {{oid}}", { oid: index.oid })}</Text>
      <Text style={styles.muted}>{copy("Git mode: {{mode}}", { mode: index.mode })}</Text>
      {index.kind === "blob" ? (
        <>
          <Text style={styles.text}>{copy("{{bytes}} bytes", { bytes: index.byteLength })}</Text>
          <LfsPointer pointer={index.pointer} />
        </>
      ) : (
        <Text style={styles.muted}>{copy("Not a regular file")}</Text>
      )}
    </>
  );
}

function LfsWorking({ working }: { working: GitToolsLfsFileDetails["working"] }) {
  const copy = useGitToolsCopy();
  if (working.kind === "absent")
    return <Text style={styles.muted}>{copy("Missing working file")}</Text>;
  if (working.kind === "non-regular")
    return <Text style={styles.muted}>{copy("Not a regular file")}</Text>;
  return (
    <>
      <Text style={styles.text}>{copy("{{bytes}} bytes", { bytes: working.byteLength })}</Text>
      <LfsPointer pointer={working.pointer} />
      <Text style={working.hashStatus === "complete" ? styles.mono : styles.muted}>
        {working.hashStatus === "complete" && working.completeSha256
          ? copy("Complete content SHA-256: {{hash}}", { hash: working.completeSha256 })
          : copy("Hashing was bounded. Full content identity is unverified.")}
      </Text>
    </>
  );
}

export function GitLfsFacts({ row }: { row: GitToolsLfsFileDetails }) {
  const copy = useGitToolsCopy();
  return (
    <View style={styles.stack} testID={`git-lfs-file-${row.path}`}>
      <Text style={styles.name}>{row.path}</Text>
      <Text style={styles.text}>{copy(contentLabels[row.content])}</Text>
      <Text style={styles.muted}>{copy("Reported repository-local filter attributes")}</Text>
      <View style={styles.warning} testID="git-lfs-index">
        <Text style={styles.name}>{copy("Index snapshot")}</Text>
        <Text style={styles.muted}>{copy(attributeLabels[row.attributes.index.reported])}</Text>
        <LfsIndex index={row.index} />
      </View>
      <View style={styles.warning} testID="git-lfs-working">
        <Text style={styles.name}>{copy("Working file")}</Text>
        <Text style={styles.muted}>{copy(attributeLabels[row.attributes.working.reported])}</Text>
        <LfsWorking working={row.working} />
      </View>
    </View>
  );
}
