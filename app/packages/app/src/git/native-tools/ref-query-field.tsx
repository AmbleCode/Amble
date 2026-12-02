import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { GitToolsQuerySchema } from "@getpaseo/protocol/git-tools";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

export function GitRefQueryField({
  kind,
  initialRef,
  pending,
  available,
  onSubmit,
}: {
  kind: "refsDetails" | "reflogDetails";
  initialRef: string;
  pending: boolean;
  available: boolean;
  onSubmit: (ref: string) => void;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const editor = useRef<EditingTextInputHandle>(null);
  const [draft, setDraft] = useState(initialRef);
  const [error, setError] = useState<string | null>(null);
  const submit = useCallback(() => {
    const exact = editor.current?.getText() ?? draft;
    setDraft(exact);
    const input = kind === "refsDetails" ? { kind, base: exact } : { kind, ref: exact };
    if (!GitToolsQuerySchema.safeParse(input).success) {
      setError("Enter HEAD or a valid full reference name.");
      return;
    }
    setError(null);
    if (available && !pending) onSubmit(exact);
  }, [draft, kind, available, pending, onSubmit]);
  return (
    <View style={styles.stack}>
      <Field
        label={copy(kind === "refsDetails" ? "Comparison base" : "Reflog reference")}
        error={error ? copy(error) : null}
      >
        <FormTextInput
          ref={editor}
          initialValue={draft}
          onChangeText={setDraft}
          editable={!pending}
          size={size}
          testID={`git-${kind}-ref`}
          accessibilityLabel={copy(kind === "refsDetails" ? "Comparison base" : "Reflog reference")}
        />
      </Field>
      <Button variant="outline" size={size} onPress={submit} disabled={!available || pending}>
        {copy(kind === "refsDetails" ? "Compare references" : "Read reflog")}
      </Button>
    </View>
  );
}
