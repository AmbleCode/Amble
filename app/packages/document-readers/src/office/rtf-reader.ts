import { OFFICE_LIMITS as limits, OfficeReadError } from "./model.js";
import { decodeSingleByte } from "./text-codecs.js";
import { applyRtfControl, type RtfState } from "./rtf-controls.js";
export class RtfReader {
  private stack: RtfState[] = [];
  private state: RtfState = { skip: false, uc: 1, fallback: 0 };
  private output = "";
  private i = 0;
  private complete = false;
  constructor(private readonly source: string) {}
  private append = (value: string) => {
    if (this.state.skip) return;
    if (this.output.length + value.length > limits.text) throw new OfficeReadError("OFFICE_LIMIT");
    this.output += value;
  };
  private symbol(value: string) {
    if (value === "*") this.state.skip = true;
    else if (this.state.fallback) this.state.fallback--;
    else if (["\\", "{", "}"].includes(value)) this.append(value);
    else if (value === "~") this.append("\u00a0");
  }
  private escape() {
    const rest = this.source.slice(this.i),
      hex = /^'([\da-f]{2})/i.exec(rest);
    if (hex) {
      this.i += 3;
      if (this.state.fallback) this.state.fallback--;
      else this.append(decodeSingleByte(new Uint8Array([parseInt(hex[1], 16)])));
      return;
    }
    const control = /^([a-z]+)(-?\d+)? ?/i.exec(rest);
    if (!control) {
      this.symbol(this.source[this.i++]);
      return;
    }
    this.i += control[0].length;
    this.i = applyRtfControl(
      control[1],
      Number(control[2]),
      this.i,
      this.source,
      this.state,
      this.append,
    );
  }
  private step(char: string) {
    if (this.complete) {
      if (!/\s/.test(char)) throw new OfficeReadError("OFFICE_INVALID");
      return;
    }
    if (char === "{") {
      this.state.fallback = 0;
      this.stack.push(this.state);
      this.state = { skip: this.state.skip, uc: this.state.uc, fallback: 0 };
      if (this.stack.length > limits.depth) throw new OfficeReadError("OFFICE_LIMIT");
    } else if (char === "}") {
      const previous = this.stack.pop();
      if (!previous) throw new OfficeReadError("OFFICE_INVALID");
      this.state = previous;
      this.state.fallback = 0;
      this.complete = !this.stack.length;
    } else if (char === "\\") this.escape();
    else if (char !== "\r" && char !== "\n") {
      if (this.state.fallback) this.state.fallback--;
      else this.append(char);
    }
  }
  read() {
    while (this.i < this.source.length) this.step(this.source[this.i++]);
    if (this.stack.length || !this.complete) throw new OfficeReadError("OFFICE_INVALID");
    return this.output;
  }
}
