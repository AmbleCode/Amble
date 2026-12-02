// Vitest resolves the native-only VS Code import here, then replaces it with the
// test's editor port. The extension build keeps the real vscode module external.
export const nativeEditorTestModule = true;
