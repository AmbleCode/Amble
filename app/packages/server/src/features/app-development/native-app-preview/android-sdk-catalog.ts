import type { ManagedToolHost } from "./managed-tools.js";

/** Google's stable repository records and independently streamed archive hashes.
 * See docs/implementation/evidence/android-managed-2026-09-23/android-official-package-metadata-2026-09-22.json and
 * docs/implementation/evidence/android-managed-2026-09-23/android-sdk-archive-hashes-2026-09-23.json. Google's XML publishes
 * SHA-1; the SHA-256 values below were computed over complete archive responses.
 * Hash evidence alone does not qualify archive layout or host architecture.
 */
export interface AndroidSdkArchiveMetadata {
  hostOs: "any" | "windows" | "macosx" | "linux";
  hostArch: "x64" | "aarch64" | null;
  url: string;
  sizeBytes: number;
  officialSha1: string;
  /** Set only after independent full-archive SHA-256 review. */
  sha256: string | null;
}

export interface AndroidSdkPackageMetadata {
  id: string;
  revision: string;
  licenseId: "android-sdk-license" | "android-sdk-arm-dbt-license";
  archives: readonly AndroidSdkArchiveMetadata[];
  minimumEmulatorRevision?: string;
}

const repository = "https://dl.google.com/android/repository/";
const verifiedSha256: Readonly<Record<string, string>> = {
  "platform-36_r02.zip": "37607369a28c5b640b3a7998868d45898ebcb777565a0e85f9acf36f29631d2e",
  "build-tools_r36_linux.zip": "5d9ac77fb6ff43d9da518a337b4fcf8f9097113df531d99ccefe80ef7ce8250b",
  "build-tools_r36_windows.zip": "aa1095cb14d83e483818a748a2c06faaeb8e601561b06a356a119a1b2ca280d3",
  "build-tools_r36_macosx.zip": "04e7f3a72044de4926fa038fa0e251a37bba1e1c3fb8beab6f8401bfd9eb4bf3",
  "platform-tools_r37.0.1-linux.zip":
    "d230f13842f60f782a8645f9c813f8f845bf36089ea7289f28c48f17979313f1",
  "platform-tools_r37.0.1-darwin.zip":
    "ee39ad5967e95c2a07f04dbcbde96b1a0c916ba376096db5d2f498b7727a5d1d",
  "platform-tools_r37.0.1-win.zip":
    "45f4d63113e895ebde0c90f194099a4676b6ac653bd28d54314a9e022bbc1a99",
  "emulator-linux_x64-15917651.zip":
    "95771e0ae431897b2a4bd2d97fa095f29a8b0624a7b216baf529f9306161c266",
  "emulator-darwin_x64-15917651.zip":
    "c1a3890f95b8868198918fad05ffca16fa20404d93547ba545ff5a5867ee7005",
  "emulator-darwin_aarch64-15917651.zip":
    "22530de9363f34ea945ecb5cad74523abd4b615f27f3c1a9899efb183ea9e144",
  "emulator-windows_x64-15917651.zip":
    "5ff441f3b12ace9b13e9cf96fb0007d233967718652a8110705e995ac47bfeb7",
  "platform-35_r02.zip": "0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0",
  "platform-34-ext7_r03.zip": "16fdb74c55e59ae3ef52def135aec713508467bd56d7dabcd8c9be31fa8b20f3",
  "platform-37.0_r02.zip": "840b23e827f96e64aea4c89a1194aac3dc5f6bad37edb231c5c795d890330e8d",
  "build-tools_r35_windows.zip": "5753c679a1b90bcf6fbc9945a2ce39dfb9e74f1df0831a1e1866ae5b594326f0",
  "build-tools_r35_macosx.zip": "530cdbd1ec315e1477624d7ed2f0f2962108d69f36eddba5894cef9ea2cedb48",
  "build-tools_r34-windows.zip": "9be665ad74ef22bf0e489b37db465074484df79b95f26d759945d5c25a47b326",
  "build-tools_r34-macosx.zip": "76bf668fe037b1a69197e298ddae5633d4d7f0f41af7ed17e537c80c1ed8a6f3",
  "sys-img/google_apis/arm64-v8a-36_r07.zip":
    "fb47d861d6f87230ee0fe70f610d579935ca77f41a0eefbf391595d3dc4b5ee2",
  "sys-img/google_apis/x86_64-36_r07.zip":
    "b1bb0769d0bed7698e61f203d7dc9bf6e7c37cd01a39d0d8788a11186bc78160",
};
const archive = (
  hostOs: AndroidSdkArchiveMetadata["hostOs"],
  hostArch: AndroidSdkArchiveMetadata["hostArch"],
  filename: string,
  sizeBytes: number,
  officialSha1: string,
): AndroidSdkArchiveMetadata => ({
  hostOs,
  hostArch,
  url: `${repository}${filename}`,
  sizeBytes,
  officialSha1,
  sha256: verifiedSha256[filename] ?? null,
});

export const ANDROID_SDK_PACKAGE_CATALOG: readonly AndroidSdkPackageMetadata[] = [
  {
    id: "platforms;android-36",
    revision: "2",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "any",
        null,
        "platform-36_r02.zip",
        65878410,
        "2c1a80dd4d9f7d0e6dd336ec603d9b5c55a6f576",
      ),
    ],
  },
  {
    id: "build-tools;36.0.0",
    revision: "36.0.0",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "windows",
        null,
        "build-tools_r36_windows.zip",
        58699878,
        "f16ccffd34de8790dede813a6c7d8e2c11a27b50",
      ),
      archive(
        "macosx",
        null,
        "build-tools_r36_macosx.zip",
        79121749,
        "199ae0047ee61e842f8ee0c6d3918e44fb9a1f83",
      ),
      archive(
        "linux",
        null,
        "build-tools_r36_linux.zip",
        63737259,
        "b0b6376977657e8ad9b969bacf4093601da2c6fb",
      ),
    ],
  },
  {
    id: "platform-tools",
    revision: "37.0.1",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "windows",
        null,
        "platform-tools_r37.0.1-win.zip",
        8044989,
        "e03e78b1d80b396f1c3358e31251cb31740e1110",
      ),
      archive(
        "macosx",
        null,
        "platform-tools_r37.0.1-darwin.zip",
        16110554,
        "6ae73f4de6452dc57e62ec02b68eed92a4c21661",
      ),
      archive(
        "linux",
        null,
        "platform-tools_r37.0.1-linux.zip",
        9054187,
        "477254aa5f903c15cf51001717bdf347fb6b53e0",
      ),
    ],
  },
  {
    id: "emulator",
    revision: "37.1.11",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "windows",
        "x64",
        "emulator-windows_x64-15917651.zip",
        441926448,
        "54fa750822ff462d57e04fc8e98e60f08df2bb61",
      ),
      archive(
        "macosx",
        "x64",
        "emulator-darwin_x64-15917651.zip",
        465773989,
        "7df8b0acbe915217dcbb576222bddfcc23e81230",
      ),
      archive(
        "macosx",
        "aarch64",
        "emulator-darwin_aarch64-15917651.zip",
        394555844,
        "f22f44948a2b7f0a0103645b9a639290eef92426",
      ),
      archive(
        "linux",
        "x64",
        "emulator-linux_x64-15917651.zip",
        334378080,
        "1b1f78891abf8ec268264356e1365c25519e8379",
      ),
    ],
  },
  {
    id: "system-images;android-36;google_apis;x86_64",
    revision: "7",
    licenseId: "android-sdk-license",
    minimumEmulatorRevision: "35.4.9",
    archives: [
      archive(
        "any",
        null,
        "sys-img/google_apis/x86_64-36_r07.zip",
        1895447397,
        "c6bf44bdcd885bb902b4ba752d111a073ad7a817",
      ),
    ],
  },
  {
    id: "system-images;android-36;google_apis;arm64-v8a",
    revision: "7",
    licenseId: "android-sdk-arm-dbt-license",
    minimumEmulatorRevision: "35.4.9",
    archives: [
      archive(
        "any",
        null,
        "sys-img/google_apis/arm64-v8a-36_r07.zip",
        1872691175,
        "5a99183b6d924da606260e45fd41a3eb8eca6eb7",
      ),
    ],
  },
  {
    id: "platforms;android-35",
    revision: "2",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "any",
        null,
        "platform-35_r02.zip",
        64273788,
        "0bb560a90a7a2cbd0dd8348224d518b638fe7949",
      ),
    ],
  },
  {
    id: "platforms;android-34",
    revision: "3",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "any",
        null,
        "platform-34-ext7_r03.zip",
        63180081,
        "1f2e9478d6a7601425ceaa553311dc43191f103d",
      ),
    ],
  },
  {
    id: "platforms;android-37.0",
    revision: "2",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "any",
        null,
        "platform-37.0_r02.zip",
        67281901,
        "ed8ebf7f8822a4de5686d427f237d2fa30ff7410",
      ),
    ],
  },
  {
    id: "build-tools;35.0.0",
    revision: "35.0.0",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "windows",
        null,
        "build-tools_r35_windows.zip",
        59878107,
        "af059bb67cf7786f45ee0db85e2d24985df1b4b6",
      ),
      archive(
        "macosx",
        null,
        "build-tools_r35_macosx.zip",
        76857898,
        "93ab8ce91230e067b5add4bfa79919c52b27f072",
      ),
      archive(
        "linux",
        null,
        "build-tools_r35_linux.zip",
        61958799,
        "2cfaa0bbb2336e9ec18ed3ecea84fa2e2af607bc",
      ),
    ],
  },
  {
    id: "build-tools;34.0.0",
    revision: "34.0.0",
    licenseId: "android-sdk-license",
    archives: [
      archive(
        "windows",
        null,
        "build-tools_r34-windows.zip",
        58253258,
        "62cfde1b6fcc3ad12a4d2ba1b537e752768bfd47",
      ),
      archive(
        "macosx",
        null,
        "build-tools_r34-macosx.zip",
        76559180,
        "00e1301387028f33753e38274401694e1a27c62f",
      ),
      archive(
        "linux",
        null,
        "build-tools_r34-linux.zip",
        61224257,
        "d6d58e0c6925a9e4d9a541e84cd1f405c2f9d2a9",
      ),
    ],
  },
];

export interface AndroidSdkPackageSelection {
  metadata: AndroidSdkPackageMetadata;
  archive: AndroidSdkArchiveMetadata | null;
  /** Null when Google's XML did not state a host architecture. */
  architectureVerified: boolean;
}

export function androidSdkPackagesForHost(
  host: ManagedToolHost,
): readonly AndroidSdkPackageSelection[] {
  const os =
    host.platform === "win32"
      ? "windows"
      : host.platform === "darwin"
        ? "macosx"
        : host.platform === "linux"
          ? "linux"
          : null;
  const arch = host.architecture === "arm64" ? "aarch64" : host.architecture;
  const imageAbi = host.architecture === "arm64" ? "arm64-v8a" : "x86_64";
  return ANDROID_SDK_PACKAGE_CATALOG.filter(
    (entry) => !entry.id.startsWith("system-images;") || entry.id.endsWith(`;${imageAbi}`),
  ).map((metadata) => {
    const selected = metadata.archives.find(
      (item) =>
        (item.hostOs === os || item.hostOs === "any") &&
        (item.hostArch === null || item.hostArch === arch),
    );
    return {
      metadata,
      archive: selected ?? null,
      architectureVerified: selected?.hostArch !== null && selected !== undefined,
    };
  });
}
