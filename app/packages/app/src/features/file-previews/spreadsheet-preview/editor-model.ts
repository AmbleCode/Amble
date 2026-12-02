import type { FileReadResult } from "@getpaseo/client/internal/daemon-client";
import type { FileWriteResult } from "@getpaseo/protocol/messages";
import { utils, type CellObject } from "xlsx";
import { readSpreadsheet, type SpreadsheetDocument } from "./model";
import { cellFromInput, editWorkbook, SpreadsheetEditError, type CellEdit } from "./edit-workbook";

export interface SpreadsheetWriteSession {
  write(bytes: Uint8Array, file: FileReadResult): Promise<FileWriteResult>;
}
export interface SpreadsheetEditorState {
  bytes: Uint8Array;
  document: SpreadsheetDocument;
  modified: boolean;
  saving: boolean;
  error: string | null;
  conflict: boolean;
  inputRevision: number;
}

/** Owns the workbook draft; refreshed observations never replace unsaved cells. */
export class SpreadsheetEditorModel {
  private file: FileReadResult;
  private changes = new Map<string, CellEdit>();
  private listeners = new Set<() => void>();
  private disposed = false;
  private writable = false;
  private epoch = 0;
  private cachesCleared = false;
  private state: SpreadsheetEditorState;
  constructor(
    file: FileReadResult,
    private readonly filename: string,
    private session: SpreadsheetWriteSession,
  ) {
    this.file = file;
    this.state = {
      bytes: file.bytes,
      document: readSpreadsheet(file.bytes, filename),
      modified: false,
      saving: false,
      error: null,
      conflict: false,
      inputRevision: 0,
    };
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.state;
  private publish(next: Partial<SpreadsheetEditorState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener();
  }
  setSession(session: SpreadsheetWriteSession, writable: boolean) {
    if (this.session !== session || this.writable !== writable) this.epoch++;
    this.session = session;
    this.writable = writable;
  }
  input(sheet: string, address: string): string {
    const change = this.changes.get(`${sheet}:${address}`);
    if (change) return change.input;
    const cell = this.state.document.workbook.Sheets[sheet]?.[address] as CellObject | undefined;
    if (cell?.f) return `=${cell.f}`;
    return cell?.v === undefined ? "" : String(cell.v);
  }
  edit(sheet: string, address: string, input: string) {
    if (this.disposed || this.state.saving || !this.writable) return;
    this.changes.set(`${sheet}:${address}`, { sheet, address, input });
    try {
      const value = cellFromInput(input);
      let workbook = this.state.document.workbook;
      if (!this.cachesCleared) {
        const sheets = Object.fromEntries(
          Object.entries(workbook.Sheets).map(([name, original]) => [
            name,
            Object.fromEntries(
              Object.entries(original).map(([cellAddress, originalValue]) => {
                const cell = originalValue as CellObject;
                return [
                  cellAddress,
                  !cellAddress.startsWith("!") && cell?.f
                    ? { ...cell, v: undefined, w: undefined }
                    : originalValue,
                ];
              }),
            ),
          ]),
        );
        workbook = { ...workbook, Sheets: sheets };
        this.cachesCleared = true;
      }
      const current = workbook.Sheets[sheet];
      if (!current) throw new SpreadsheetEditError("SPREADSHEET_CELL_INVALID");
      const previous = current[address] as CellObject | undefined;
      const updated = { ...previous, ...value, w: undefined, h: undefined, f: value.f, v: value.v };
      const range = utils.decode_range(current["!ref"] ?? address);
      const p = utils.decode_cell(address);
      range.s.r = Math.min(range.s.r, p.r);
      range.s.c = Math.min(range.s.c, p.c);
      range.e.r = Math.max(range.e.r, p.r);
      range.e.c = Math.max(range.e.c, p.c);
      const document = {
        ...this.state.document,
        workbook: {
          ...workbook,
          Sheets: {
            ...workbook.Sheets,
            [sheet]: { ...current, [address]: updated, "!ref": utils.encode_range(range) },
          },
        },
      };
      this.publish({ document, modified: true, error: null });
    } catch {
      // Invalid input stays in the draft and cannot submit an earlier valid cell.
      this.publish({ modified: true, error: "SPREADSHEET_CELL_INVALID" });
    }
  }
  observe(file: FileReadResult) {
    if (this.disposed || file.revision === this.file.revision) return;
    if (this.state.modified || this.state.saving) {
      this.publish({ conflict: true, error: "SPREADSHEET_CONFLICT" });
      return;
    }
    this.file = file;
    this.cachesCleared = false;
    this.publish({
      bytes: file.bytes,
      document: readSpreadsheet(file.bytes, this.filename),
      conflict: false,
      error: null,
      inputRevision: this.state.inputRevision + 1,
    });
  }
  reload(file: FileReadResult) {
    if (this.state.saving) return;
    this.changes.clear();
    this.file = file;
    this.cachesCleared = false;
    this.publish({
      bytes: file.bytes,
      document: readSpreadsheet(file.bytes, this.filename),
      modified: false,
      conflict: false,
      error: null,
      inputRevision: this.state.inputRevision + 1,
    });
  }
  save = async () => {
    if (
      this.disposed ||
      !this.writable ||
      !this.state.modified ||
      this.state.saving ||
      this.state.conflict
    )
      return;
    let bytes: Uint8Array;
    try {
      bytes = editWorkbook(this.file.bytes, this.filename, [...this.changes.values()]);
    } catch (error) {
      this.publish({
        error: error instanceof SpreadsheetEditError ? error.code : "SPREADSHEET_WRITE_FAILED",
      });
      return;
    }
    this.publish({ saving: true, error: null });
    const epoch = this.epoch;
    try {
      const result = await this.session.write(bytes, this.file);
      if (this.disposed || epoch !== this.epoch) return;
      if (result.status === "written" && result.revision) {
        this.file = {
          ...this.file,
          bytes,
          size: result.size,
          revision: result.revision,
          modifiedAt: result.modifiedAt,
        };
        this.changes.clear();
        this.publish({
          bytes,
          document: readSpreadsheet(bytes, this.filename),
          modified: false,
          conflict: false,
          error: null,
          inputRevision: this.state.inputRevision + 1,
        });
      } else if (result.status === "conflict")
        this.publish({ conflict: true, error: "SPREADSHEET_CONFLICT" });
      else this.publish({ error: "SPREADSHEET_WRITE_FAILED" });
    } catch {
      if (epoch === this.epoch) this.publish({ error: "SPREADSHEET_WRITE_FAILED" });
    } finally {
      this.publish({ saving: false });
    }
  };
  dispose() {
    this.disposed = true;
    this.epoch++;
    this.listeners.clear();
  }
}
