/**
 * Phones: one file per recording in the app's own documents. The first line says which computer
 * and chat it belongs to; each further line is one segment of base64 PCM.
 */
import { Directory, File, Paths } from "expo-file-system";
import type { RecordingBackend, StoredRecording } from "./recording-store.types";

const SUFFIX = ".dictation";

function directory(): Directory {
  const target = new Directory(Paths.document, "amble-dictation");
  if (!target.exists) target.create({ intermediates: true, idempotent: true });
  return target;
}

const fileFor = (id: string) => new File(directory(), `${id}${SUFFIX}`);

/** A line cut short by the app closing mid-write is dropped. */
const isWhole = (line: string) => line.length > 0 && line.length % 4 === 0;

export function createRecordingBackend(): RecordingBackend {
  return {
    async list() {
      const found: StoredRecording[] = [];
      for (const entry of directory().list()) {
        if (!(entry instanceof File) || !entry.name.endsWith(SUFFIX)) continue;
        try {
          const [header] = (await entry.text()).split("\n", 1);
          found.push(JSON.parse(header) as StoredRecording);
        } catch {
          // Left on disk: an unreadable file is not ours to delete.
        }
      }
      return found;
    },
    async read(id) {
      const [, ...lines] = (await fileFor(id).text()).split("\n");
      return lines.filter(isWhole);
    },
    async append(recording, _seq, segment) {
      const file = fileFor(recording.id);
      if (!file.exists) {
        file.create();
        file.write(`${JSON.stringify(recording)}\n`);
      }
      file.write(`${segment}\n`, { append: true });
    },
    async remove(id) {
      const file = fileFor(id);
      if (file.exists) file.delete();
    },
  };
}
