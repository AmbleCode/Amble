import { describe, expect, it } from 'vitest';
import { decodeLatin1 } from './latin1';

describe('decodeLatin1', () => {
  it('passes ASCII through unchanged', () => {
    const bytes = new TextEncoder().encode('HTTP/1.1 200 OK\r\n');
    expect(decodeLatin1(bytes)).toBe('HTTP/1.1 200 OK\r\n');
  });

  it('maps every byte to the code point of the same value', () => {
    const bytes = new Uint8Array(256);
    for (let value = 0; value < 256; value += 1) bytes[value] = value;
    const decoded = decodeLatin1(bytes);

    expect(decoded).toHaveLength(256);
    for (let value = 0; value < 256; value += 1) {
      expect(decoded.charCodeAt(value)).toBe(value);
    }
  });

  it('keeps the 0x80-0x9f range distinct, unlike windows-1252', () => {
    // These are the only bytes where ISO-8859-1 and windows-1252 disagree, so
    // they fail loudly if the decoder is ever swapped for a labelled decoder.
    const decoded = decodeLatin1(new Uint8Array([0x80, 0x9f, 0xa0]));
    expect(decoded).toBe('\u0080\u009f\u00a0');
    expect(decoded).not.toBe('\u20ac\u2122\u00a0');
  });

  it('decodes spans that cross the internal chunk boundary', () => {
    const bytes = new Uint8Array(0x2000 * 2 + 7);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = index % 256;
    const decoded = decodeLatin1(bytes);

    expect(decoded).toHaveLength(bytes.length);
    expect(decoded.charCodeAt(0x1fff)).toBe(0x1fff % 256);
    expect(decoded.charCodeAt(0x2000)).toBe(0x2000 % 256);
    expect(decoded.charCodeAt(bytes.length - 1)).toBe((bytes.length - 1) % 256);
  });

  it('decodes a view without reading outside its window', () => {
    const backing = new Uint8Array([0x41, 0x42, 0x43, 0x44]);
    expect(decodeLatin1(backing.subarray(1, 3))).toBe('BC');
  });

  it('returns an empty string for no bytes', () => {
    expect(decodeLatin1(new Uint8Array(0))).toBe('');
  });
});
