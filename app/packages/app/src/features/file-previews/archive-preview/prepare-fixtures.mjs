import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const directory = path.resolve(process.argv[2]);
await mkdir(directory, { recursive: true });
for (const name of [
  "test_read_format_rar5_stored.rar",
  "test_read_format_rar5_compressed.rar",
  "test_read_format_rar.rar",
  "test_read_format_rar_subblock.rar",
  "test_read_format_rar4_encrypted.rar",
  "test_read_format_7zip_encryption_header.7z",
  "test_read_format_7zip_lzma1.7z",
]) {
  const url = `https://raw.githubusercontent.com/libarchive/libarchive/master/libarchive/test/${name}.uu`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status}: ${name}`);
  const encoded = await response.text();
  const bytes = [];
  for (const line of encoded.split(/\r?\n/).slice(1)) {
    if (line === "end") break;
    const length = (line.charCodeAt(0) - 32) & 63;
    const output = [];
    for (let i = 1; i < line.length; i += 4) {
      const a = (line.charCodeAt(i) - 32) & 63,
        b = (line.charCodeAt(i + 1) - 32) & 63,
        c = (line.charCodeAt(i + 2) - 32) & 63,
        d = (line.charCodeAt(i + 3) - 32) & 63;
      output.push((a << 2) | (b >> 4), ((b & 15) << 4) | (c >> 2), ((c & 3) << 6) | d);
    }
    bytes.push(...output.slice(0, length));
  }
  await writeFile(path.join(directory, name), new Uint8Array(bytes));
  console.log(`${name}: ${bytes.length} bytes`);
}
