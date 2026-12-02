import { useCallback, useEffect, useRef } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extension-placeholder";
import { Bold, Italic, List, ListOrdered, Quote, Code2, Undo2, Redo2, Link2 } from "lucide-react";
import { documentExtensions } from "./markdown";
import { SlashCommands, type Block } from "./slash-commands";
import { editorLinkKind } from "../../native-editor/bridge";
// Adapted by Amble: page links stay with the injected Dots navigation owner.
export default function RichEditor({
  value,
  onChange,
  onNotice,
  onPageLink,
  additionalBlocks,
}: {
  additionalBlocks?: () => Block[];
  value: string;
  onChange: (value: string) => void;
  onNotice: (message: string) => void;
  onPageLink?: (href: string) => void;
}) {
  const change = useRef(onChange);
  change.current = onChange;
  const notice = useRef(onNotice);
  notice.current = onNotice;
  const emitted = useRef(value);
  const pageLink = useRef(onPageLink);
  pageLink.current = onPageLink;
  const extraBlocks = useRef(additionalBlocks);
  extraBlocks.current = additionalBlocks;
  const editor = useEditor({
    extensions: [
      ...documentExtensions(),
      Markdown,
      Placeholder.configure({
        placeholder: "Start writing, or type / for blocks…",
      }),
      SlashCommands.configure({ additionalBlocks: () => extraBlocks.current?.() ?? [] }),
    ],
    content: value,
    contentType: "markdown",
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "document-prose",
        "aria-label": "Page content",
        role: "textbox",
        "aria-multiline": "true",
      },
      handleClick: (_view, _pos, event) => {
        const target = event.target instanceof Element ? event.target.closest("a") : null;
        const href = target?.getAttribute("href");
        if (href && editorLinkKind(href) === "page" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          pageLink.current?.(href);
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const html = event.clipboardData?.getData("text/html") ?? "";
        if (/<(img|iframe|script)\b/i.test(html)) {
          event.preventDefault();
          notice.current(
            "Images and embedded content are not supported here. Use Markdown source to keep their original markup.",
          );
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      const markdown = updatedEditor.getMarkdown();
      if (markdown.length > 100000) {
        updatedEditor.commands.setContent(emitted.current, {
          contentType: "markdown",
          emitUpdate: false,
        });
        notice.current(
          "This edit exceeds 100,000 characters and was not applied. The previous document is preserved.",
        );
        return;
      }
      emitted.current = markdown;
      change.current(markdown);
    },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) =>
      currentEditor
        ? {
            bold: currentEditor.isActive("bold"),
            italic: currentEditor.isActive("italic"),
            bullet: currentEditor.isActive("bulletList"),
            ordered: currentEditor.isActive("orderedList"),
            quote: currentEditor.isActive("blockquote"),
            code: currentEditor.isActive("codeBlock"),
            undo: currentEditor.can().undo(),
            redo: currentEditor.can().redo(),
          }
        : null,
  });
  useEffect(() => {
    if (editor && value !== emitted.current) {
      emitted.current = value;
      editor.commands.setContent(value, {
        contentType: "markdown",
        emitUpdate: false,
      });
    }
  }, [editor, value]);
  const bold = useCallback(() => editor?.chain().focus().toggleBold().run(), [editor]);
  const italic = useCallback(() => editor?.chain().focus().toggleItalic().run(), [editor]);
  const bullet = useCallback(() => editor?.chain().focus().toggleBulletList().run(), [editor]);
  const ordered = useCallback(() => editor?.chain().focus().toggleOrderedList().run(), [editor]);
  const quote = useCallback(() => editor?.chain().focus().toggleBlockquote().run(), [editor]);
  const code = useCallback(() => editor?.chain().focus().toggleCodeBlock().run(), [editor]);
  const undo = useCallback(() => editor?.chain().focus().undo().run(), [editor]);
  const redo = useCallback(() => editor?.chain().focus().redo().run(), [editor]);
  const link = useCallback(() => {
    if (!editor) return;
    const url = window.prompt(
      "Link URL (https:// or an internal page link)",
      editor.getAttributes("link").href ?? "",
    );
    if (url === null) return;
    if (!url) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    if (!editorLinkKind(url)) {
      notice.current("Use a public http(s) URL or an internal page link.");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  }, [editor]);
  if (!editor) return <div className="editor-loading">Loading editor…</div>;
  return (
    <>
      <div className="format-toolbar" role="toolbar" aria-label="Text formatting">
        <button
          type="button"
          title="Bold (⌘/Ctrl B)"
          aria-label="Bold"
          aria-pressed={state?.bold}
          onClick={bold}
        >
          <Bold size={16} />
        </button>
        <button
          type="button"
          title="Italic (⌘/Ctrl I)"
          aria-label="Italic"
          aria-pressed={state?.italic}
          onClick={italic}
        >
          <Italic size={16} />
        </button>
        <span className="toolbar-divider" />
        <button
          type="button"
          title="Bullet list"
          aria-label="Bullet list"
          aria-pressed={state?.bullet}
          onClick={bullet}
        >
          <List size={17} />
        </button>
        <button
          type="button"
          title="Numbered list"
          aria-label="Numbered list"
          aria-pressed={state?.ordered}
          onClick={ordered}
        >
          <ListOrdered size={17} />
        </button>
        <button
          type="button"
          title="Quote"
          aria-label="Quote"
          aria-pressed={state?.quote}
          onClick={quote}
        >
          <Quote size={15} />
        </button>
        <button
          type="button"
          title="Code block"
          aria-label="Code block"
          aria-pressed={state?.code}
          onClick={code}
        >
          <Code2 size={17} />
        </button>
        <button type="button" title="Add link" aria-label="Add link" onClick={link}>
          <Link2 size={16} />
        </button>
        <span className="toolbar-divider" />
        <button type="button" aria-label="Undo" title="Undo" disabled={!state?.undo} onClick={undo}>
          <Undo2 size={16} />
        </button>
        <button type="button" aria-label="Redo" title="Redo" disabled={!state?.redo} onClick={redo}>
          <Redo2 size={16} />
        </button>
      </div>
      <EditorContent editor={editor} />
      <p className="editor-hint">
        Type <kbd>/</kbd> for blocks · ⌘/Ctrl + S to save
      </p>
    </>
  );
}
