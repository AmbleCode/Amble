import { useMemo, type CSSProperties } from "react";
import {
  MARKDOWN_COPY_FENCE_SOURCE_ATTRIBUTE,
  MARKDOWN_COPY_LANGUAGE_ATTRIBUTE,
} from "@/assistant-selection-copy/markup";
import { MAX_PICTURE_HEIGHT, type SvgPictureViewProps } from "./types";

/** An `<img>`: a browser runs no script in an SVG image and fetches nothing for it. */
export function SvgPictureView({ picture, source, label, onError }: SvgPictureViewProps) {
  const style = useMemo<CSSProperties>(() => {
    const ratio = picture.width / picture.height;
    return {
      display: "block",
      width: "100%",
      objectFit: "contain",
      maxWidth: Math.min(picture.width, MAX_PICTURE_HEIGHT * ratio),
      height: "auto",
      aspectRatio: `${picture.width} / ${picture.height}`,
    };
  }, [picture.width, picture.height]);
  return (
    <div
      {...{
        [MARKDOWN_COPY_FENCE_SOURCE_ATTRIBUTE]: source,
        [MARKDOWN_COPY_LANGUAGE_ATTRIBUTE]: "svg",
      }}
    >
      <img
        src={picture.uri}
        alt={label}
        style={style}
        onError={onError}
        data-testid="svg-picture"
      />
    </div>
  );
}
