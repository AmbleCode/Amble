/** Same installed API; the fixture bypasses Vitest's native-only null alias. */
declare module "@gorhom/bottom-sheet/lib/module/index.js" {
  export * from "@gorhom/bottom-sheet";
  export { default } from "@gorhom/bottom-sheet";
}
