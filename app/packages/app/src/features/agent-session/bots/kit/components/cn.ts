/**
 * Joins class names, dropping the empty ones. Kit components draw with Amble styles; class names
 * only reach the compatibility layer's class table, which applies them in order so the later one
 * wins where two set the same thing.
 */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}
