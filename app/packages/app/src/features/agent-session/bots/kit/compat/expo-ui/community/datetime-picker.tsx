// A time or a date. Amble asks for a time as text ("09:00"), as the schedule form does, on every
// platform; a date as an ISO day ("2026-12-04"). A change is reported only for a valid value.
import { useCallback, useRef, useState } from "react";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useShownText } from "../../heroui/input";

export interface DateTimePickerEvent {
  type: "set" | "dismissed";
  nativeEvent: { timestamp: number };
}

function format(mode: "time" | "date", value: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return mode === "time"
    ? `${pad(value.getHours())}:${pad(value.getMinutes())}`
    : `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

/** The value typed, on the day or at the time of `base`, or null while it is not valid. */
export function parsePicked(mode: "time" | "date", text: string, base: Date): Date | null {
  if (mode === "time") {
    const match = text.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    const next = new Date(base);
    next.setHours(hours, minutes, 0, 0);
    return next;
  }
  const match = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const next = new Date(base);
  next.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return next.getMonth() === Number(match[2]) - 1 ? next : null;
}

export default function DateTimePicker({
  mode = "date",
  value,
  onChange,
  onValueChange,
  disabled,
  accessibilityLabel,
  testID,
}: {
  mode?: "time" | "date";
  value: Date;
  onChange?: (event: DateTimePickerEvent, date?: Date) => void;
  onValueChange?: (event: DateTimePickerEvent, date: Date) => void;
  display?: string;
  themeVariant?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const shown = format(mode, value);
  const [text, setText] = useState(shown);
  const editor = useRef<EditingTextInputHandle>(null);
  useShownText(editor, shown);
  const change = useCallback(
    (next: string) => {
      setText(next);
      const picked = parsePicked(mode, next, value);
      if (!picked) return;
      const event: DateTimePickerEvent = {
        type: "set",
        nativeEvent: { timestamp: picked.getTime() },
      };
      onValueChange?.(event, picked);
      onChange?.(event, picked);
    },
    [mode, onChange, onValueChange, value],
  );
  return (
    <FormTextInput
      ref={editor}
      initialValue={shown}
      onChangeText={change}
      editable={!disabled}
      invalid={parsePicked(mode, text, value) === null}
      placeholder={mode === "time" ? "09:00" : "2026-01-31"}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    />
  );
}
