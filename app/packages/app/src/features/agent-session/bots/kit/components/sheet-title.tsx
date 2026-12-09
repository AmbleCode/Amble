/**
 * A sheet's own title. Amble's sheets (`AdaptiveModalSheet` and the menu sheet) draw their title
 * and handle on every platform, so this draws nothing; it is kept so shared sheets need no edit.
 */
export function SheetTitle(_props: { title: string; className?: string }) {
  return null;
}
