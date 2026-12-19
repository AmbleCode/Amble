// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/svgReply.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: its own module.

export type SvgView = "source" | "broken";

const LIMIT = 200;
const views = new Map<string, SvgView>();

/** What a drawing was left showing, kept past a remount (a settling reply, a recycled row). */
export function svgView(source: string): SvgView | undefined {
  return views.get(source);
}

/** Undefined is the picture. The least recently set are forgotten first. */
export function rememberSvgView(source: string, view: SvgView | undefined): void {
  views.delete(source);
  if (view) views.set(source, view);
  if (views.size > LIMIT) views.delete(views.keys().next().value!);
}
