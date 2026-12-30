import assert from 'node:assert/strict';
import { closeSync, openSync, readSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { join } from 'node:path';
import { forbiddenPackagePath, sensitiveTextKinds } from './check-desktop-package.mjs';
import { legalNames, sha256 } from './lib/foundation-desktop-candidate.mjs';
import { regular } from './lib/foundation-android-candidate.mjs';

const entryBound = 128 * 1024 ** 2;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

// Read bounded entries without extracting paths or loading a whole native artifact.
export function openAndroidZip(file, { allowSigningBlock = false } = {}) {
  const size = regular(file, 2 * 1024 ** 3).size;
  assert.ok(size >= 22, 'Invalid Android ZIP.');
  const fd = openSync(file, 'r');
  function read(offset, length) {
    assert.ok(
      Number.isSafeInteger(offset) && offset >= 0 && length >= 0 && offset + length <= size,
    );
    const bytes = Buffer.alloc(length);
    let count = 0;
    while (count < length) {
      const next = readSync(fd, bytes, count, length - count, offset + count);
      assert.ok(next, 'Truncated Android ZIP.');
      count += next;
    }
    return bytes;
  }
  try {
    const tailStart = Math.max(0, size - 65557);
    const tail = read(tailStart, size - tailStart);
    let end = tail.length - 22;
    while (
      end >= 0 &&
      !(
        tail.readUInt32LE(end) === 0x06054b50 &&
        end + 22 + tail.readUInt16LE(end + 20) === tail.length
      )
    )
      end--;
    assert.ok(end >= 0, 'Missing ZIP directory.');
    assert.equal(tail.readUInt16LE(end + 4), 0, 'Multi-disk ZIP forbidden.');
    assert.equal(tail.readUInt16LE(end + 6), 0, 'Multi-disk ZIP forbidden.');
    const count = tail.readUInt16LE(end + 10);
    assert.equal(tail.readUInt16LE(end + 8), count);
    assert.ok(count > 0 && count < 50_000, 'ZIP entry bound exceeded.');
    const directorySize = tail.readUInt32LE(end + 12);
    const directoryOffset = tail.readUInt32LE(end + 16);
    assert.ok(
      directorySize <= 16 * 1024 ** 2 && directoryOffset + directorySize === tailStart + end,
      'Unsupported ZIP64 or directory layout.',
    );
    const signed =
      directoryOffset >= 24 &&
      read(directoryOffset - 16, 16).equals(Buffer.from('APK Sig Block 42'));
    assert.ok(
      !signed || allowSigningBlock,
      'APK signing block forbidden for unsigned engineering output.',
    );
    const central = read(directoryOffset, directorySize);
    const entries = [];
    const names = new Set();
    let cursor = 0;
    let total = 0;
    const ranges = [];
    for (let index = 0; index < count; index++) {
      assert.ok(
        cursor + 46 <= central.length && central.readUInt32LE(cursor) === 0x02014b50,
        'Invalid ZIP entry.',
      );
      const flags = central.readUInt16LE(cursor + 8);
      const method = central.readUInt16LE(cursor + 10);
      const crc = central.readUInt32LE(cursor + 16);
      const compressed = central.readUInt32LE(cursor + 20);
      const bytes = central.readUInt32LE(cursor + 24);
      const nameLength = central.readUInt16LE(cursor + 28);
      const extraLength = central.readUInt16LE(cursor + 30);
      const commentLength = central.readUInt16LE(cursor + 32);
      assert.equal(central.readUInt16LE(cursor + 34), 0);
      const mode = central.readUInt32LE(cursor + 38) >>> 16;
      const offset = central.readUInt32LE(cursor + 42);
      assert.ok(cursor + 46 + nameLength + extraLength + commentLength <= central.length);
      const nameBytes = central.subarray(cursor + 46, cursor + 46 + nameLength);
      const name = new TextDecoder('utf-8', { fatal: true }).decode(nameBytes);
      assert.ok(
        name &&
          !/[\\:]/.test(name) &&
          ![...name].some((char) => char.codePointAt(0) < 32) &&
          !name.startsWith('/') &&
          !name
            .split('/')
            .some(
              (part, i, parts) =>
                part === '..' || part === '.' || (!part && i !== parts.length - 1),
            ),
        'Unsafe ZIP path.',
      );
      assert.ok(!names.has(name), 'Duplicate ZIP path.');
      names.add(name);
      assert.ok(
        (mode & 0xf000) !== 0xa000 && (!mode || [0, 0x4000, 0x8000].includes(mode & 0xf000)),
        'Unsupported ZIP entry type.',
      );
      assert.ok(
        !(flags & ~0x080e) && [0, 8].includes(method),
        'Encrypted or unsupported ZIP entry.',
      );
      assert.ok(
        compressed <= entryBound && bytes <= entryBound && (total += bytes) <= 2 * 1024 ** 3,
        'ZIP decode bound exceeded.',
      );
      const local = read(offset, 30);
      assert.equal(local.readUInt32LE(0), 0x04034b50);
      assert.equal(local.readUInt16LE(6), flags);
      assert.equal(local.readUInt16LE(8), method);
      if (!(flags & 8)) {
        assert.equal(local.readUInt32LE(14), crc, 'ZIP local CRC differs.');
        assert.equal(local.readUInt32LE(18), compressed, 'ZIP local compressed size differs.');
        assert.equal(local.readUInt32LE(22), bytes, 'ZIP local size differs.');
      }
      const localNameLength = local.readUInt16LE(26);
      assert.ok(read(offset + 30, localNameLength).equals(nameBytes), 'ZIP local name differs.');
      const dataOffset = offset + 30 + localNameLength + local.readUInt16LE(28);
      assert.ok(dataOffset + compressed <= directoryOffset, 'ZIP data overlaps directory.');
      ranges.push([offset, dataOffset + compressed]);
      entries.push({ name, method, bytes, dataOffset, compressed, crc });
      cursor += 46 + nameLength + extraLength + commentLength;
    }
    assert.equal(cursor, central.length);
    ranges.sort((a, b) => a[0] - b[0]);
    assert.ok(
      ranges.every((range, i) => !i || range[0] >= ranges[i - 1][1]),
      'Overlapping ZIP entries.',
    );
    return {
      entries,
      read(entry) {
        const encoded = read(entry.dataOffset, entry.compressed);
        const bytes =
          entry.method === 0 ? encoded : inflateRawSync(encoded, { maxOutputLength: entryBound });
        assert.equal(bytes.length, entry.bytes, 'ZIP size differs.');
        assert.equal(crc32(bytes), entry.crc, 'ZIP CRC differs.');
        return bytes;
      },
      sha256() {
        const hash = createHash('sha256');
        for (let offset = 0; offset < size; offset += 1024 ** 2)
          hash.update(read(offset, Math.min(1024 ** 2, size - offset)));
        return hash.digest('hex');
      },
      size,
      close: () => closeSync(fd),
    };
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}

export function auditElf(bytes, abi) {
  assert.ok(
    bytes.length >= 52 && bytes.subarray(0, 4).equals(Buffer.from([0x7f, 69, 76, 70])),
    'Native library is not ELF.',
  );
  const is64 = ['arm64-v8a', 'x86_64'].includes(abi);
  assert.equal(bytes[4], is64 ? 2 : 1, 'ELF class differs from ABI.');
  assert.equal(bytes[5], 1, 'Unsupported ELF byte order.');
  assert.equal(
    bytes.readUInt16LE(18),
    { 'arm64-v8a': 183, x86_64: 62, 'armeabi-v7a': 40, x86: 3 }[abi],
    'ELF machine differs from ABI.',
  );
  const integer = (offset) => {
    const value = is64 ? Number(bytes.readBigUInt64LE(offset)) : bytes.readUInt32LE(offset);
    assert.ok(Number.isSafeInteger(value), 'ELF integer bound exceeded.');
    return value;
  };
  const offset = integer(is64 ? 32 : 28);
  const width = bytes.readUInt16LE(is64 ? 54 : 42);
  const count = bytes.readUInt16LE(is64 ? 56 : 44);
  assert.ok(
    count > 0 &&
      count < 1024 &&
      width === (is64 ? 56 : 32) &&
      offset + count * width <= bytes.length,
    'ELF program table invalid.',
  );
  const loads = [];
  const relros = [];
  for (let i = 0; i < count; i++) {
    const start = offset + i * width;
    const type = bytes.readUInt32LE(start);
    if (type === 1) {
      const alignment = integer(start + (is64 ? 48 : 28));
      const fileOffset = integer(start + (is64 ? 8 : 4));
      const virtual = integer(start + (is64 ? 16 : 8));
      const memorySize = integer(start + (is64 ? 40 : 20));
      assert.ok(Number.isSafeInteger(virtual + memorySize), 'ELF memory range bound exceeded.');
      loads.push({
        start: virtual,
        end: virtual + memorySize,
        flags: bytes.readUInt32LE(start + (is64 ? 4 : 24)),
      });
      assert.ok(fileOffset + integer(start + (is64 ? 32 : 16)) <= bytes.length);
      if (is64)
        assert.ok(
          alignment >= 16384 &&
            Math.log2(alignment) % 1 === 0 &&
            (virtual - fileOffset) % 16384 === 0,
          'ELF LOAD is not 16 KB aligned.',
        );
    }
    if (is64 && type === 0x6474e552) {
      const virtual = integer(start + 16);
      const end = virtual + integer(start + 40);
      assert.ok(Number.isSafeInteger(end), 'ELF memory range bound exceeded.');
      relros.push({ start: virtual, end });
    }
  }
  assert.ok(loads.length > 0, 'ELF LOAD missing.');
  for (const relro of relros) {
    if (relro.end % 16384 === 0) continue;
    // Bionic rounds RELRO protection outwards to whole pages. A whole-LOAD
    // RELRO can end in padding, provided rounding protects no other LOAD bytes.
    // Keep partial-LOAD RELRO rejection: writable suffix bytes must stay writable.
    const owner = loads.find(
      (load) =>
        load.flags === 6 &&
        load.start === relro.start &&
        load.end > load.start &&
        load.end <= relro.end &&
        relro.end <= Math.ceil(load.end / 16384) * 16384,
    );
    const pageStart = Math.floor(relro.start / 16384) * 16384;
    const pageEnd = Math.ceil(relro.end / 16384) * 16384;
    assert.ok(
      owner &&
        Number.isSafeInteger(pageEnd) &&
        !loads.some(
          (load) =>
            load !== owner && load.end > load.start && load.start < pageEnd && load.end > pageStart,
        ),
      'ELF RELRO end is not 16 KB aligned and rounding may protect other LOAD bytes.',
    );
  }
}

export function auditManifestXml(xml, expected, { diagnosticProfile = false } = {}) {
  assert.ok(
    typeof xml === 'string' && xml.length < 4 * 1024 ** 2 && !/<!/.test(xml),
    'Invalid manifest XML.',
  );
  const tags = (name) =>
    [...xml.matchAll(new RegExp(`<${name}(?=[\\s/>])[^>]*>`, 'g'))].map((match) => match[0]);
  const one = (name) => {
    const found = tags(name);
    assert.equal(found.length, 1, `Expected one ${name}.`);
    return found[0];
  };
  const attr = (tag, name) => {
    const found = [...tag.matchAll(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'g'))];
    assert.ok(found.length <= 1 && !found[0]?.[1].includes('&'), 'Ambiguous manifest attribute.');
    return found[0]?.[1];
  };
  const manifest = one('manifest');
  assert.equal(attr(manifest, 'package'), expected.applicationId, 'Android identity differs.');
  assert.equal(attr(manifest, 'android:versionName'), expected.versionName);
  assert.equal(attr(manifest, 'android:versionCode'), String(expected.versionCode));
  const sdk = one('uses-sdk');
  assert.equal(attr(sdk, 'android:minSdkVersion'), String(expected.minSdk));
  assert.equal(attr(sdk, 'android:targetSdkVersion'), String(expected.targetSdk));
  const debug = attr(one('application'), 'android:debuggable');
  assert.ok(debug === undefined || debug === 'false', 'Debuggable release forbidden.');
  const profileable = tags('profileable');
  assert.equal(profileable.length, diagnosticProfile ? 1 : 0, 'Profileable manifest mode differs.');
  if (diagnosticProfile)
    assert.equal(
      attr(profileable[0], 'android:shell'),
      'true',
      'Profileable manifest mode differs.',
    );
  const permissionTags = [...tags('uses-permission'), ...tags('uses-permission-sdk-23')];
  const permissions = permissionTags.map((tag) => attr(tag, 'android:name')).sort();
  assert.ok(permissions.every(Boolean), 'Invalid permission entry.');
  assert.ok(
    !permissions.includes('android.permission.SYSTEM_ALERT_WINDOW'),
    'Release overlay permission forbidden.',
  );
  for (const tag of permissionTags) {
    if (
      [
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
      ].includes(attr(tag, 'android:name'))
    ) {
      const bound = attr(tag, 'android:maxSdkVersion');
      assert.ok(
        bound !== undefined && /^\d+$/.test(bound) && Number(bound) <= 32,
        'Legacy storage permission must end by API 32.',
      );
    }
  }
  assert.equal(
    permissions.includes('com.android.vending.BILLING'),
    expected.distribution === 'play',
    'Billing permission differs from distribution.',
  );
  return {
    ...expected,
    debuggable: false,
    profileableShell: diagnosticProfile,
    permissions,
    permissionPolicyAccepted: false,
  };
}

export function auditAndroidPayload(
  file,
  kind,
  legalSource,
  expected,
  { r8MappingSha256, diagnosticProfile = false } = {},
) {
  assert.ok(['apk', 'aab'].includes(kind));
  if (r8MappingSha256 !== undefined) {
    assert.equal(kind, 'aab', 'R8 metadata belongs only in an AAB.');
    assert.match(r8MappingSha256, /^[a-f0-9]{64}$/);
  }
  const zip = openAndroidZip(file);
  try {
    let foundR8Mapping = false;
    const prefix = kind === 'aab' ? 'base/' : '';
    const appConfigPath = `${prefix}assets/app.config`;
    const appConfigEntry = zip.entries.find((entry) => entry.name === appConfigPath);
    assert.ok(appConfigEntry, 'Packaged app config missing.');
    const appConfigBytes = zip.read(appConfigEntry);
    assert.ok(appConfigBytes.length < 1024 ** 2, 'Packaged app config exceeds bound.');
    const appConfig = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(appConfigBytes));
    assert.equal(
      appConfig?.extra?.profileBuild,
      diagnosticProfile,
      'Packaged profile mode differs.',
    );
    assert.ok(
      zip.entries.some(
        (entry) =>
          entry.name === `${prefix}${kind === 'aab' ? 'manifest/' : ''}AndroidManifest.xml`,
      ),
      'Packaged manifest missing.',
    );
    assert.deepEqual(
      zip.entries
        .filter(
          (entry) => entry.name.startsWith(`${prefix}assets/legal/`) && !entry.name.endsWith('/'),
        )
        .map((entry) => entry.name.slice(`${prefix}assets/legal/`.length))
        .sort(),
      [...legalNames].sort(),
    );
    const libraries = [];
    for (const entry of zip.entries) {
      const name = entry.name;
      // AGP's private AAB diagnostics are not a shipped JavaScript source map.
      // Admit only the exact R8 output pinned by the producer; APKs retain the map denial.
      const r8Mapping =
        kind === 'aab' &&
        name === 'BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map' &&
        /^[a-f0-9]{64}$/.test(r8MappingSha256 ?? '');
      assert.ok(!/^META-INF\/.*\.(?:SF|RSA|DSA|EC)$/i.test(name), 'JAR/APK signature forbidden.');
      assert.ok(
        (r8Mapping || !forbiddenPackagePath(name)) &&
          !/\.(?:tsx?|mts|cts|jks|keystore)$/i.test(name),
        'Excluded Android payload input.',
      );
      const data = zip.read(entry);
      if (r8Mapping) {
        foundR8Mapping = true;
        assert.equal(sha256(data), r8MappingSha256, 'R8 mapping differs from the producer output.');
        const text = data.toString('utf8');
        assert.ok(Buffer.from(text, 'utf8').equals(data), 'R8 mapping must be UTF-8 text.');
        assert.match(text, /^# compiler: R8\r?$/m, 'Expected R8 mapping metadata.');
        assert.match(text, /^\S+ -> \S+:\r?$/m, 'Expected R8 class mapping.');
      }
      if (name.startsWith(`${prefix}assets/legal/`) && !name.endsWith('/')) {
        const original = join(legalSource, name.slice(`${prefix}assets/legal/`.length));
        regular(original);
        assert.ok(data.equals(readFileSync(original)), 'Packaged legal bytes differ.');
      }
      if (
        r8Mapping ||
        name === appConfigPath ||
        /\.(?:bundle|js|json|html|txt|xml|ya?ml|md)$/.test(name)
      ) {
        const text = data.toString('utf8');
        assert.equal(sensitiveTextKinds(text).length, 0, 'Sensitive Android payload content.');
        assert.ok(!/sourceMappingURL\s*=\s*data:/i.test(text), 'Inline source map forbidden.');
      }
      if (name.endsWith('.so')) {
        const match = new RegExp(`^${prefix}lib/([^/]+)/[^/]+\\.so$`).exec(name);
        assert.ok(match && match[1] === expected.abi, 'Unexpected native library ABI/path.');
        auditElf(data, expected.abi);
        if (kind === 'apk' && entry.method === 0 && ['arm64-v8a', 'x86_64'].includes(expected.abi))
          assert.equal(entry.dataOffset % 16384, 0, 'APK native ZIP alignment is not 16 KB.');
        libraries.push(name);
      }
    }
    assert.ok(libraries.length > 0, 'Native payload missing.');
    assert.ok(r8MappingSha256 === undefined || foundR8Mapping, 'Pinned R8 mapping is missing.');
    return {
      kind,
      bytes: zip.size,
      sha256: zip.sha256(),
      files: zip.entries.length,
      legalFiles: legalNames.length,
      packagedProfileBuild: diagnosticProfile,
      ...(foundR8Mapping ? { r8MappingSha256 } : {}),
      libraries,
      signing: 'unsigned-structural-audit',
      pageAlignment: ['arm64-v8a', 'x86_64'].includes(expected.abi)
        ? '16 KB static ELF/ZIP checks'
        : '32-bit ABI; 16 KB check not applicable',
      runtimeAcceptance: false,
    };
  } finally {
    zip.close();
  }
}

// The watch app has no app config or legal assets, so it has its own checks. Its one native
// library is AndroidX's path iterator, which Compose brings in; any other stays forbidden.
const wearNativeLibrary =
  /^lib\/(arm64-v8a|armeabi-v7a|x86|x86_64)\/libandroidx\.graphics\.path\.so$/;

export function auditWearPayload(file, kind) {
  assert.ok(['apk', 'aab'].includes(kind));
  const prefix = kind === 'aab' ? 'base/' : '';
  const zip = openAndroidZip(file);
  try {
    for (const entry of zip.entries) {
      const name = entry.name;
      assert.ok(!/^META-INF\/.*\.(?:SF|RSA|DSA|EC)$/i.test(name), 'JAR/APK signature forbidden.');
      const abi = name.startsWith(prefix)
        ? wearNativeLibrary.exec(name.slice(prefix.length))?.[1]
        : undefined;
      // As in the phone AAB, R8's mapping is Play's diagnostics, not a shipped source map.
      const r8Mapping =
        kind === 'aab' &&
        name === 'BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map';
      assert.ok(
        (r8Mapping || !forbiddenPackagePath(name)) &&
          !/\.(?:tsx?|mts|cts|jks|keystore)$/i.test(name) &&
          (abi !== undefined || !/\.so$/i.test(name)),
        'Excluded Wear OS payload input.',
      );
      const data = zip.read(entry);
      if (abi !== undefined) {
        auditElf(data, abi);
        if (kind === 'apk' && entry.method === 0 && ['arm64-v8a', 'x86_64'].includes(abi))
          assert.equal(entry.dataOffset % 16384, 0, 'APK native ZIP alignment is not 16 KB.');
      }
      if (/\.(?:js|json|html|txt|xml|ya?ml|md)$/.test(name))
        assert.equal(
          sensitiveTextKinds(data.toString('utf8')).length,
          0,
          'Sensitive Wear OS payload content.',
        );
    }
    return {
      kind,
      bytes: zip.size,
      sha256: zip.sha256(),
      files: zip.entries.length,
      signing: 'unsigned-structural-audit',
    };
  } finally {
    zip.close();
  }
}

export function auditWearManifestXml(xml, expected) {
  assert.ok(
    typeof xml === 'string' && xml.length < 4 * 1024 ** 2 && !/<!/.test(xml),
    'Invalid manifest XML.',
  );
  const tags = (name) =>
    [...xml.matchAll(new RegExp(`<${name}(?=[\\s/>])[^>]*>`, 'g'))].map((match) => match[0]);
  const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1];
  const [manifest] = tags('manifest');
  // The Data Layer links the two apps only under one package name (and one signing key).
  assert.equal(attr(manifest ?? '', 'package'), expected.applicationId, 'Wear OS identity differs.');
  assert.equal(attr(manifest, 'android:versionName'), expected.versionName);
  assert.equal(attr(manifest, 'android:versionCode'), String(expected.versionCode));
  const debug = attr(tags('application')[0] ?? '', 'android:debuggable');
  assert.ok(debug === undefined || debug === 'false', 'Debuggable release forbidden.');
  assert.ok(
    tags('uses-feature').some(
      (tag) => attr(tag, 'android:name') === 'android.hardware.type.watch',
    ),
    'The Wear OS app must require a watch.',
  );
  return { ...expected, debuggable: false };
}
