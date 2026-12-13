import { forwardRef } from "react";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { Input, type InputProps } from "./input";

/** A text control for a few lines: the app's form text input, multiline. */
export const TextArea = forwardRef<EditingTextInputHandle, InputProps>(function TextArea(
  { numberOfLines = 4, ...props },
  ref,
) {
  return <Input ref={ref} {...props} multiline numberOfLines={numberOfLines} />;
});
