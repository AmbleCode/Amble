import { useCallback, useRef, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";

export function TextFileSelection({
  label,
  maxBytes,
  onSelect,
  onStart,
  onError,
  disabled,
}: {
  label: string;
  nativeHint: string;
  maxBytes: number;
  onSelect(text: string): void;
  onStart(): void;
  onError(error: "fileFailed" | "tooLarge"): void;
  disabled: boolean;
}) {
  const latestSelection = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const choose = useCallback(() => fileInput.current?.click(), []);
  const select = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      const selection = ++latestSelection.current;
      if (!file) return;
      onStart();
      if (file.size > maxBytes) {
        onError("tooLarge");
        return;
      }
      try {
        const text = await file.text();
        if (fileInput.current && selection === latestSelection.current) onSelect(text);
      } catch {
        if (fileInput.current && selection === latestSelection.current) onError("fileFailed");
      }
    },
    [maxBytes, onStart, onError, onSelect],
  );
  return (
    <>
      <input ref={fileInput} type="file" hidden disabled={disabled} onChange={select} />
      <Button variant="outline" size="sm" disabled={disabled} onPress={choose}>
        {label}
      </Button>
    </>
  );
}
