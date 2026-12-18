// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ReactNode } from "react";

/**
 * An inert stand-in for `@/components/adaptive-modal-sheet`: the sheet renders its children in
 * place and every helper is a pass-through.
 *
 * Spread it into a `vi.mock` factory and override what the test drives. Do not use
 * `importOriginal` for that module in browser tests: loading the real sheet in the factory waits
 * on the other mocked modules it imports.
 */
const Passthrough = ({ children }: { children?: ReactNode }) => children ?? null;
const Empty = () => null;

export const SHEET_HORIZONTAL_PADDING_SCALE = 6;
export const FULL_SHEET_SNAP_POINTS = ["92%"];
export const AdaptiveModalSheet = Passthrough;
export const SheetBackground = Passthrough;
export const SheetHandle = Empty;
export const SheetDragArea = Passthrough;
export const SheetBottomInset = Empty;
export const SheetHeaderIconButton = Empty;
export const SheetHeaderMenuButton = Empty;
export const SheetHeaderSubtitle = Empty;
export const SheetHeaderView = Empty;
export const InlineHeaderView = Empty;
export const AdaptiveTextInput = Empty;
export const SheetFooter = Passthrough;
