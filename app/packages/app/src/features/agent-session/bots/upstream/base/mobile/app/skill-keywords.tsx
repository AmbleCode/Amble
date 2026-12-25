import { useState } from "react";
import { Button } from "@/features/agent-session/bots/kit/compat/heroui/button";
import { Input } from "@/features/agent-session/bots/kit/compat/heroui/input";
import { Label } from "@/features/agent-session/bots/kit/compat/heroui/label";
import { TextField } from "@/features/agent-session/bots/kit/compat/heroui/text-field";

/**
 * Keywords for one switched-on skill, separated by commas. The skill is offered to the Bot only
 * when a chat's first message holds one; with none it is offered on every turn.
 */
export function SkillKeywords({
  title,
  keywords,
  busy,
  onSave,
}: {
  title: string;
  keywords: readonly string[];
  busy: boolean;
  onSave(keywords: string[]): void;
}) {
  const saved = keywords.join(", ");
  const [text, setText] = useState(saved);
  const parsed = text
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);
  const changed = parsed.join(", ") !== saved;
  return (
    <TextField>
      <Label>{`${title}: keywords`}</Label>
      <Input
        placeholder="Only when the first message has one. Blank: always."
        value={text}
        onChangeText={setText}
        onSubmitEditing={() => changed && onSave(parsed)}
      />
      {changed ? (
        <Button isDisabled={busy} onPress={() => onSave(parsed)}>
          Save keywords
        </Button>
      ) : null}
    </TextField>
  );
}
