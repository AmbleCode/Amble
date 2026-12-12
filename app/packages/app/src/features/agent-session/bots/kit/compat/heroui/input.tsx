import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { classStyleOf } from "../class-style";
import { useFieldState } from "./field-context";

type FormTextInputProps = React.ComponentProps<typeof FormTextInput>;

export type InputProps = Omit<FormTextInputProps, "invalid" | "initialValue" | "ref"> & {
  value?: string;
  defaultValue?: string;
  className?: string;
  isInvalid?: boolean;
  isDisabled?: boolean;
};

/**
 * Keeps an editor showing `value` when it changes from outside (a reset, a loaded record) while
 * the person's own typing flows out through `onChangeText`.
 */
export function useShownText(
  editor: React.RefObject<EditingTextInputHandle | null>,
  value: string | undefined,
) {
  useEffect(() => {
    const handle = editor.current;
    if (handle && value !== undefined && handle.getText() !== value) handle.replaceText(value);
  }, [editor, value]);
}

/** A one-line text control: the app's form text input, invalid when its field is. */
export const Input = forwardRef<EditingTextInputHandle, InputProps>(function Input(
  { className, isInvalid, isDisabled, style, editable, value, defaultValue, ...props },
  ref,
) {
  const field = useFieldState();
  const editor = useRef<EditingTextInputHandle>(null);
  useImperativeHandle(ref, () => editor.current as EditingTextInputHandle, []);
  useShownText(editor, value);
  const disabled = isDisabled ?? field.isDisabled;
  return (
    <FormTextInput
      ref={editor}
      {...props}
      initialValue={value ?? defaultValue}
      editable={disabled ? false : editable}
      invalid={isInvalid ?? field.isInvalid}
      style={[classStyleOf(className), style]}
    />
  );
});
