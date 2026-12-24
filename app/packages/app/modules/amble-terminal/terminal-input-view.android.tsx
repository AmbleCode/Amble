import { requireNativeView } from "expo";
import { forwardRef, useCallback, type Ref } from "react";
import type { ViewProps } from "react-native";
import type {
  AmbleTerminalInputKeyEvent,
  AmbleTerminalInputViewHandle,
  AmbleTerminalInputViewProps,
} from "./terminal-input-view";

export type {
  AmbleTerminalInputKeyEvent,
  AmbleTerminalInputViewHandle,
  AmbleTerminalInputViewProps,
};

interface NativeAmbleTerminalInputViewProps extends ViewProps {
  ref?: Ref<AmbleTerminalInputViewHandle>;
  onTerminalInput?: (event: { nativeEvent: { data: string } }) => void;
  onTerminalKey?: (event: { nativeEvent: AmbleTerminalInputKeyEvent }) => void;
  onFocusChange?: (event: { nativeEvent: { focused: boolean } }) => void;
}

const NativeAmbleTerminalInputView = requireNativeView<NativeAmbleTerminalInputViewProps>(
  "AmbleTerminal",
  "AmbleTerminalInputView",
);

export const AmbleTerminalInputView = forwardRef<
  AmbleTerminalInputViewHandle,
  AmbleTerminalInputViewProps
>(function AmbleTerminalInputView(
  { onTerminalInput, onTerminalKey, onFocusChange, ...props },
  ref,
) {
  const handleTerminalInput = useCallback(
    (event: { nativeEvent: { data: string } }) => onTerminalInput?.(event.nativeEvent.data),
    [onTerminalInput],
  );
  const handleTerminalKey = useCallback(
    (event: { nativeEvent: AmbleTerminalInputKeyEvent }) => onTerminalKey?.(event.nativeEvent),
    [onTerminalKey],
  );
  const handleFocusChange = useCallback(
    (event: { nativeEvent: { focused: boolean } }) => onFocusChange?.(event.nativeEvent.focused),
    [onFocusChange],
  );

  return (
    <NativeAmbleTerminalInputView
      {...props}
      ref={ref}
      onTerminalInput={handleTerminalInput}
      onTerminalKey={handleTerminalKey}
      onFocusChange={handleFocusChange}
    />
  );
});
