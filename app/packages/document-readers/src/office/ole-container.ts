import { OFFICE_LIMITS as limits, OfficeReadError } from "./model.js";
function invalid(): never {
  throw new OfficeReadError("OFFICE_INVALID");
}
function bound(value: number, max: number) {
  if (value > max) throw new OfficeReadError("OFFICE_LIMIT");
}
interface Entry {
  type: number;
  length: number;
  start: number;
  links: number[];
}
function header(bytes: Uint8Array) {
  if (
    bytes.length < 512 ||
    ![0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((b, i) => bytes[i] === b)
  )
    invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    shift = view.getUint16(30, true),
    version = view.getUint16(26, true);
  const validVersion = (shift === 9 && version === 3) || (shift === 12 && version === 4);
  if (
    view.getUint16(28, true) !== 0xfffe ||
    !validVersion ||
    view.getUint16(32, true) !== 6 ||
    view.getUint32(56, true) !== 4096
  )
    invalid();
  const size = 2 ** shift,
    sectors = bytes.length / size - 1;
  if (!Number.isInteger(sectors)) invalid();
  return { view, size, sectors };
}
class OlePreflight {
  private readonly view: DataView;
  private readonly size: number;
  private readonly sectors: number;
  private readonly owners: Uint8Array;
  private fat: number[] = [];
  private fatIds: number[] = [];
  private difatIds = new Set<number>();
  private directory: number[] = [];
  private entries: Entry[] = [];
  private claimedBytes = 0;
  private contentAllocation = 0;
  private miniFat: number[] = [];
  private miniOwners = new Set<number>();
  constructor(private readonly bytes: Uint8Array) {
    const meta = header(bytes);
    this.view = meta.view;
    this.size = meta.size;
    this.sectors = meta.sectors;
    this.owners = new Uint8Array(this.sectors);
  }
  private sector(id: number) {
    if (id < 0 || id >= this.sectors) invalid();
    return this.bytes.subarray((id + 1) * this.size, (id + 2) * this.size);
  }
  private table(id: number) {
    const bytes = this.sector(id);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  private words(id: number) {
    const table = this.table(id);
    return Array.from({ length: this.size / 4 }, (_, i) => table.getInt32(i * 4, true));
  }
  private addFat(id: number) {
    if (id === -1) return;
    this.sector(id);
    if (this.fatIds.includes(id)) invalid();
    this.fatIds.push(id);
  }
  private readFat() {
    for (let i = 0; i < 109; i++) this.addFat(this.view.getInt32(76 + 4 * i, true));
    const count = this.view.getUint32(72, true);
    bound(count, 64);
    let id = this.view.getInt32(68, true);
    for (let i = 0; i < count; i++) {
      if (this.difatIds.has(id)) invalid();
      this.difatIds.add(id);
      const table = this.table(id);
      for (let j = 0; j < this.size / 4 - 1; j++) this.addFat(table.getInt32(j * 4, true));
      id = table.getInt32(this.size - 4, true);
    }
    if (id !== -2 && id !== -1) invalid();
    if (this.fatIds.length !== this.view.getUint32(44, true)) invalid();
    this.fat = this.fatIds.flatMap((fatId) => this.words(fatId));
    if (this.fat.length < this.sectors) invalid();
  }
  private validateFat() {
    const incoming = new Uint8Array(this.sectors),
      status = new Uint8Array(this.sectors);
    for (let i = 0; i < this.sectors; i++) {
      const next = this.fat[i];
      if (next < -4 || next >= this.sectors || (next >= 0 && ++incoming[next] > 1)) invalid();
    }
    for (let start = 0; start < this.sectors; start++) {
      let at = start;
      const path: number[] = [];
      while (at >= 0 && !status[at]) {
        status[at] = 1;
        path.push(at);
        at = this.fat[at];
      }
      if (at >= 0 && status[at] === 1) invalid();
      for (const id of path) status[id] = 2;
    }
  }
  private reserve(id: number) {
    this.sector(id);
    if (this.owners[id]) invalid();
    this.owners[id] = 1;
  }
  private chain(start: number, expected?: number) {
    const ids: number[] = [];
    let at = start;
    for (; at >= 0; at = this.fat[at]) {
      if (expected !== undefined && ids.length >= expected) invalid();
      this.reserve(at);
      ids.push(at);
      bound((this.claimedBytes += this.size), limits.expandedBytes);
    }
    if (at !== -2 || (expected !== undefined && ids.length !== expected)) invalid();
    return ids;
  }
  private reserveMetadata() {
    for (const id of this.fatIds) {
      if (this.fat[id] !== -3) invalid();
      this.reserve(id);
    }
    for (const id of this.difatIds) {
      if (this.fat[id] !== -4) invalid();
      this.reserve(id);
    }
    this.directory = this.chain(this.view.getInt32(48, true));
    bound((this.directory.length * this.size) / 128, limits.members + this.size / 128);
  }
  private entry(table: DataView, id: number, at: number): Entry {
    const type = table.getUint8(at + 66),
      nameLength = table.getUint16(at + 64, true);
    if (![0, 1, 2, 5].includes(type)) invalid();
    if (type && (nameLength < 2 || nameLength > 64)) invalid();
    const length = table.getUint32(at + 120, true) + table.getUint32(at + 124, true) * 4294967296;
    if ((type === 0 || type === 1) && length !== 0) invalid();
    if (type === 5 && id * this.size + at !== this.directory[0] * this.size) invalid();
    if (type === 2) bound(length, limits.memberBytes);
    if (type === 5) bound(length, limits.expandedBytes);
    return {
      type,
      length,
      start: table.getInt32(at + 116, true),
      links: [68, 72, 76].map((offset) => table.getInt32(at + offset, true)),
    };
  }
  private readEntries() {
    this.entries = this.directory.flatMap((id) => {
      const table = this.table(id);
      return Array.from({ length: this.size / 128 }, (_, i) => this.entry(table, id, i * 128));
    });
    bound(this.entries.filter((e) => e.type).length, limits.members);
    bound(
      this.entries.filter((e) => e.type === 2).reduce((n, e) => n + e.length, 0),
      limits.expandedBytes,
    );
    const count = this.view.getUint32(64, true);
    bound(count, this.sectors);
    this.miniFat = this.chain(this.view.getInt32(60, true), count).flatMap((id) => this.words(id));
    if (!this.entries[0] || this.entries[0].type !== 5) invalid();
  }
  private miniStream(entry: Entry) {
    let at = entry.start;
    for (let remaining = entry.length; remaining > 0; remaining -= 64) {
      if (
        at < 0 ||
        at >= this.miniFat.length ||
        at * 64 >= this.entries[0].length ||
        this.miniOwners.has(at)
      )
        invalid();
      this.miniOwners.add(at);
      at = this.miniFat[at];
    }
    if (at !== -2) invalid();
    // CFB concatenates padded mini-sectors and slices to size.
    this.contentAllocation += Math.ceil(entry.length / 64) * 64 + entry.length;
  }
  private validateStreams() {
    for (const entry of this.entries) {
      if (!entry.length) {
        if (![0, -1, -2].includes(entry.start)) invalid();
        continue;
      }
      if (entry.type === 5 || entry.length >= 4096) {
        this.chain(entry.start, Math.ceil(entry.length / this.size));
        if (entry.type === 2) this.contentAllocation += entry.length;
      } else this.miniStream(entry);
      bound(this.contentAllocation, limits.expandedBytes);
    }
  }
  private allocationBudget() {
    // Model the installed CFB chain-cache order. Descending/fragmented chains
    // can amplify concatenation even when every physical stream is exclusive.
    const checked = new Uint8Array(this.sectors),
      cached = new Uint8Array(this.sectors);
    let allocation = this.contentAllocation;
    const count = (start: number, mark: boolean) => {
      for (let at = start; at >= 0; at = this.fat[at]) {
        bound((allocation += this.size), limits.expandedBytes);
        if (mark) checked[at] = 1;
      }
    };
    const directoryStart = this.view.getInt32(48, true);
    for (let i = 0; i < this.sectors; i++) {
      const start = (i + directoryStart) % this.sectors;
      if (checked[start]) continue;
      count(start, true);
      cached[start] = 1;
    }
    for (const entry of this.entries) {
      if (entry.type !== 5 && entry.length >= 4096 && !cached[entry.start]) {
        count(entry.start, false);
        cached[entry.start] = 1;
      }
    }
  }
  private directoryTree() {
    const visited = new Set<number>();
    const walk = (at: number, depth: number) => {
      if (at === -1) return;
      if (at < 0 || at >= this.entries.length || !this.entries[at].type || visited.has(at))
        invalid();
      bound(depth, limits.depth);
      visited.add(at);
      for (const next of this.entries[at].links) walk(next, depth + 1);
    };
    walk(0, 0);
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (entry.type && !visited.has(i)) invalid();
      if (!entry.type && entry.links.some((link) => link !== -1 && link !== 0)) invalid();
      if (entry.type === 2 && entry.links[2] !== -1) invalid();
    }
  }
  validate() {
    this.readFat();
    this.validateFat();
    this.reserveMetadata();
    this.readEntries();
    this.validateStreams();
    this.allocationBudget();
    this.directoryTree();
  }
}
/** No CFB invocation until physical ownership and projected buffer allocations are bounded. */
export function validateOle(bytes: Uint8Array) {
  new OlePreflight(bytes).validate();
}
