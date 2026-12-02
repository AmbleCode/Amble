# Amble Virtual Display driver source

This is a source-only fork of RustDeskIddDriver
under the Microsoft Public
License. The pinned upstream license is `LICENSE` in this directory. Amble's
changes add an independent device identity and owner-bound IOCTLs. The original
sample driver is not a runtime dependency.

2026-11-25: merged upstream `1eac3d28ad077e82662396869f0df364bf990992` (frame statistics
reporting for discarded frames; monitor-context cleanup on object cleanup). Not compiled or
installed here: the Windows driver qualification must be re-run before this change is claimed
qualified.

Build `RustDeskIddDriver.sln` for Release x64 or ARM64 with Visual Studio C++,
the matching Windows SDK and WDK, and WDK Visual Studio integration. The INF
targets Windows 11 or later, IddCx 1.2, and UMDF 2.25. Do not install an
unsigned package on a user's computer.
Before packaging, set a release `DriverVer`, generate a catalog, and sign the
driver/package under Microsoft's driver-signing requirements. The intended
service, catalog, binary, and root hardware ID are all `AmbleVirtualIdd`.

`owner-lease.test.cpp` is a focused MSVC unit check independent of the WDK.
It asserts the owner token/file-cookie lease behavior and controller/driver
IOCTL ABI. The production gate and remaining installed checks are documented
in `../windows-driver.md`.

For an isolated x64 source check, the official NuGet packages used were
`Microsoft.Windows.WDK.x64` 10.0.26100.6584 (110,872,506 bytes, SHA-256
`C393D03DFB640B5C92F546B32F6770EF68CD3AAF691956E7D66D8E2C28A1B55E`)
and `Microsoft.Windows.SDK.CPP.x64` 10.0.26100.6584 (52,245,405 bytes,
SHA-256 `C29CE7A4641CB37EE32EBB8078CC65CFBABC7025076BCFBA869039204B1E960D`).
These hashes record the files fetched from NuGet over HTTPS; they were not
compared against an independent signed package manifest. The SDK already
installed on the test machine supplied the user-mode link libraries.

From an x64 Visual Studio Developer Command Prompt, set `SRC` to the
`RustDeskIddDriver` directory, `OUT` to an empty scratch directory, `WDK` to
the extracted WDK package's `c` directory, and `SDK` to the installed Windows
Kits `10` directory. Then run:

```bat
"%SDK%\bin\10.0.26100.0\x64\tracewpp.exe" -um -I"%SDK%\bin\10.0.26100.0\WppConfig\Rev1" -Scan:"%SRC%\Trace.h" -oDir:"%OUT%" "%SRC%\Driver.cpp"
cl /nologo /c /EHsc /std:c++17 /D_WIN64 /D_AMD64_ /DAMD64 /DUMDF_DRIVER /DIDDCX_VERSION_MAJOR=1 /DIDDCX_VERSION_MINOR=2 /DIDDCX_MINIMUM_VERSION_REQUIRED=2 /I"%SRC%" /I"%OUT%" /I"%WDK%\Include\10.0.26100.0\um\iddcx\1.2" /I"%WDK%\Include\wdf\umdf\2.25" "%SRC%\Driver.cpp" /Fo:"%OUT%\Driver.obj"
link /nologo /DLL /MACHINE:X64 /SUBSYSTEM:WINDOWS /OUT:"%OUT%\AmbleVirtualIdd.dll" /LIBPATH:"%WDK%\Lib\10.0.26100.0\um\x64\iddcx\1.2" /LIBPATH:"%WDK%\Lib\wdf\umdf\x64\2.25" /LIBPATH:"%WDK%\Lib\10.0.26100.0\um\x64" "%OUT%\Driver.obj" iddcxstub.lib WdfDriverStubUm.lib ntdllp.lib OneCoreUAP.lib avrt.lib d3d11.lib dxgi.lib ole32.lib uuid.lib
"%WDK%\tools\10.0.26100.0\x64\infverif.exe" /w /stampinf "%SRC%\RustDeskIddDriver.inf"
"%WDK%\tools\10.0.26100.0\x64\infverif.exe" /u /stampinf "%SRC%\RustDeskIddDriver.inf"
```

That sequence compiled and linked an **unsigned test DLL** and passed both
INF checks. A normal WDK project build, catalog/signing, and installed test
are separate release gates.

`../windows-owner-access.cpp` is the separate, one-time admin setup path for
the installing user's SID; it is not an IOCTL broker and is not packaged or
invoked by Amble yet. MSVC x64 `/W4 /WX` compilation of that file and its
`windows-owner-access.test.cpp` policy test passed. The request form captures
the caller's SID before UAC, so over-the-shoulder elevation cannot silently
grant the administrator's different SID. It changes only a recognized Amble
device ACL and never grants all Interactive Users access. Property readback is
not installed interface access proof; see `../windows-driver.md`.
