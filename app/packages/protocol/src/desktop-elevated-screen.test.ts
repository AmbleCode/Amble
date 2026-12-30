import { describe, expect, it } from "vitest";
import {
  createElevatedScreenAssembler,
  elevatedScreenRequestPlaintext,
} from "./desktop-elevated-screen.js";

function chunk(
  picture: number,
  index: number,
  count: number,
  data: number[],
  size: [number, number] = [1600, 900],
  lock = 9,
): Uint8Array {
  const out = new Uint8Array(18 + data.length);
  const view = new DataView(out.buffer);
  out[0] = 1;
  view.setUint32(2, picture);
  view.setUint16(6, index);
  view.setUint16(8, count);
  view.setUint16(10, size[0]);
  view.setUint16(12, size[1]);
  view.setUint32(14, lock);
  out.set(data, 18);
  return out;
}

describe("elevated screen pictures", () => {
  it("asks with exactly the shape the service accepts", () => {
    expect(new TextDecoder().decode(elevatedScreenRequestPlaintext())).toBe('{"kind":"screen"}');
  });

  it("joins the chunks of one picture in order", () => {
    const assembler = createElevatedScreenAssembler();
    expect(assembler.push(chunk(4, 0, 2, [1, 2]))).toEqual({ status: "partial" });
    expect(assembler.push(chunk(4, 1, 2, [3]))).toEqual({
      status: "picture",
      picture: { jpeg: Uint8Array.of(1, 2, 3), width: 1600, height: 900, lock: 9 },
    });
  });

  it("reports that there is no picture", () => {
    expect(createElevatedScreenAssembler().push(chunk(1, 0, 0, [], [0, 0]))).toEqual({
      status: "none",
      unlocked: false,
    });
    expect(createElevatedScreenAssembler().push(chunk(1, 0, 0, [], [0, 0], 0))).toEqual({
      status: "none",
      unlocked: true,
    });
  });

  it("discards a picture that skips, mixes or overflows", () => {
    const assembler = createElevatedScreenAssembler();
    assembler.push(chunk(1, 0, 3, [1]));
    expect(assembler.push(chunk(1, 2, 3, [1])).status).toBe("invalid");
    assembler.push(chunk(2, 0, 2, [1]));
    expect(assembler.push(chunk(3, 1, 2, [1])).status).toBe("invalid");
    expect(assembler.push(chunk(5, 1, 2, [1])).status).toBe("invalid");
    expect(assembler.push(chunk(6, 0, 500, [1])).status).toBe("invalid");
    expect(assembler.push(chunk(7, 0, 1, [1], [4000, 900])).status).toBe("invalid");
    expect(assembler.push(chunk(8, 0, 1, [])).status).toBe("invalid");
    expect(assembler.push(Uint8Array.of(1, 0, 0)).status).toBe("invalid");
    // One picture is of one lock screen.
    assembler.push(chunk(9, 0, 2, [1]));
    expect(assembler.push(chunk(9, 1, 2, [1], [1600, 900], 10)).status).toBe("invalid");
  });
});
