import { zipSync } from "fflate";
import {
  PagesDocument,
  KeynoteDocument,
  StyleHandle,
  keynoteSchema,
  type IWorkDocument,
} from "cupertino-files";
import { appleArchive } from "../archive";
import { iwaText } from "../iwa";
import { APPLE_MAX_BYTES, ApplePreviewError } from "../errors";

/** Admit bytes through the existing ZIP/Snappy/wire budgets before the richer read-only model. */
export function openAppleLayout(
  bytes: Uint8Array,
  fileName: string,
): PagesDocument | KeynoteDocument {
  if (bytes.length > APPLE_MAX_BYTES) throw new ApplePreviewError("APPLE_TOO_LARGE");
  const budget = { expanded: 0, members: 0 };
  const files = appleArchive(bytes, budget);
  if ([...files.keys()].some((name) => /(?:^|\/)(?:encryption|password)|\.iwpv2$/i.test(name)))
    throw new ApplePreviewError("APPLE_ENCRYPTED");
  const inner = files.get("Index.zip");
  if (inner) {
    files.delete("Index.zip");
    for (const [name, data] of appleArchive(inner, budget)) {
      const path = name.startsWith("Index/") ? name : `Index/${name}`;
      if (files.has(path)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
      files.set(path, data);
    }
  }
  if (![...files.keys()].some((name) => /^Index\/.*\.iwa$/i.test(name)))
    throw new ApplePreviewError("APPLE_UNSUPPORTED");
  iwaText(files, budget, true, true);
  // The second package consumer receives stored, preflighted members, never attacker-controlled deflate.
  const admitted = zipSync(Object.fromEntries(files), { level: 0 });
  const document = /\.(key|keynote)$/i.test(fileName)
    ? KeynoteDocument.load(admitted)
    : PagesDocument.load(admitted);
  validateStyles(document);
  validateSlideTree(document);
  return document;
}
function validateSlideTree(document: IWorkDocument) {
  if (document.app !== "keynote") return;
  const depths = new Map<bigint, number>();
  let work = 0;
  for (const { obj } of document.store.allObjects()) {
    if (obj.type !== 4 || depths.has(obj.identifier)) continue;
    const pending = [{ object: obj, exiting: false }],
      visiting = new Set<bigint>();
    while (pending.length) {
      if (++work > 200000) throw new ApplePreviewError("APPLE_TOO_LARGE");
      const item = pending.pop()!,
        id = item.object.identifier;
      if (depths.has(id)) continue;
      const children = item.object.message
        .getMessages(keynoteSchema.SlideNode.CHILDREN)
        .map((ref) => document.store.resolve(ref))
        .filter((child) => child?.type === 4);
      if (children.length > 200) throw new ApplePreviewError("APPLE_TOO_LARGE");
      if (item.exiting) {
        const depth =
          1 + Math.max(0, ...children.map((child) => depths.get(child!.identifier) ?? 0));
        if (depth > 128) throw new ApplePreviewError("APPLE_TOO_LARGE");
        depths.set(id, depth);
        visiting.delete(id);
        continue;
      }
      if (visiting.has(id)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
      visiting.add(id);
      pending.push({ object: item.object, exiting: true });
      for (const child of children) pending.push({ object: child!, exiting: false });
    }
  }
}
function validateStyles(document: IWorkDocument) {
  let objects = 0,
    steps = 0;
  const depths = new Map<bigint, number>();
  for (const { obj } of document.store.allObjects()) {
    if (++objects > 100000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    if (![2021, 2022, 2023].includes(obj.type) || depths.has(obj.identifier)) continue;
    const chain = new Set<bigint>();
    for (
      let style: StyleHandle | undefined = new StyleHandle(document.store, obj);
      style;
      style = style.parent()
    ) {
      if (chain.has(style.id)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
      if (depths.has(style.id)) {
        if (chain.size + depths.get(style.id)! > 128)
          throw new ApplePreviewError("APPLE_TOO_LARGE");
        break;
      }
      if (++steps > 200000 || chain.size >= 128) throw new ApplePreviewError("APPLE_TOO_LARGE");
      chain.add(style.id);
    }
    let parentDepth = 0;
    const parent = new StyleHandle(document.store, obj);
    for (let style: StyleHandle | undefined = parent; style; style = style.parent()) {
      if (depths.has(style.id)) {
        parentDepth = depths.get(style.id)!;
        break;
      }
    }
    const ids = [...chain];
    for (let index = ids.length - 1; index >= 0; index--) depths.set(ids[index], ++parentDepth);
  }
}
