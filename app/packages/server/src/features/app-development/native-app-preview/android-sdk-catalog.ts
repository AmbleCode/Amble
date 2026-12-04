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
