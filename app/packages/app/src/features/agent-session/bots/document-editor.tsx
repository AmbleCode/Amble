import {
  NativeDocumentEditor,
  type DocumentEditorProps,
} from "./native-editor/native-document-editor";

export const supportsVisualEditor = true;
export function DocumentEditor({
  extensionScope: _extensionScope,
  ...props
}: DocumentEditorProps & { extensionScope?: import("./extensions/index").ChordsExtensionScope }) {
  return <NativeDocumentEditor key={props.page.id} {...props} />;
}
