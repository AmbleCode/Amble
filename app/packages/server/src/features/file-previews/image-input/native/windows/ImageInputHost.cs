// Owned image-decoder supervisor, Windows x64 / Framework 4.x. No package dependencies.
// Job limits derive from the independently reviewed qualification/image-decoder-11b.
// Atomic Job assignment/handle inheritance follow the existing ProjectJobHost owner.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

internal static class ImageInputHost
{
    private const int MaximumInput = 32 * 1024 * 1024, MaximumOutput = 4096;
    private const uint DeadlineMs = 10000;
    private const ulong MemoryBytes = 536870912;
    private static volatile bool canceled, inputFailed, inputReady;
    private static byte[] request;
    private static IntPtr job, child;

    private static void Require(bool value)
    { if (!value) throw new InvalidOperationException("IMAGE_WORKER_NATIVE_FAILURE"); }

    private static void ReadParent()
    {
        try
        {
            using (Stream input = new BufferedStream(Console.OpenStandardInput(), 65536))
            using (MemoryStream data = new MemoryStream())
            {
                int next;
                while ((next = input.ReadByte()) != '\n')
                {
                    if (next < 0 || data.Length >= MaximumInput) throw new InvalidDataException();
                    data.WriteByte((byte)next);
                }
                request = data.ToArray();
                inputReady = true;
                // Parent keeps this private pipe open until checked helper exit. EOF,
                // cancel or any second frame all terminate this single request.
                input.ReadByte();
                canceled = true;
            }
        }
        catch { inputFailed = true; canceled = true; }
    }

    private sealed class Capture
    {
        internal volatile bool Done, Failed;
        internal byte[] Bytes;
        internal void Read(object streamObject)
        {
            try
            {
                using (Stream stream = (Stream)streamObject)
                using (MemoryStream data = new MemoryStream())
                {
                    byte[] buffer = new byte[1024];
                    int count;
                    while ((count = stream.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        if (data.Length + count > MaximumOutput) throw new InvalidDataException();
                        data.Write(buffer, 0, count);
                    }
                    Bytes = data.ToArray();
                }
            }
            catch { Failed = true; }
            finally { Done = true; }
        }
    }

    private static FileStream TakeStream(ref IntPtr handle, FileAccess access)
    {
        SafeFileHandle owned = new SafeFileHandle(handle, true);
        handle = IntPtr.Zero;
        try { return new FileStream(owned, access, 4096, false); }
        catch { owned.Dispose(); throw; }
    }

    private static string Quote(string value)
    {
        if (!Path.IsPathRooted(value) || value.IndexOf('"') >= 0 || value.IndexOf('\0') >= 0 || value.EndsWith("\\"))
            throw new InvalidDataException();
        return "\"" + value + "\"";
    }

    private static string Execute(string executable, string entry, bool electron, Stopwatch deadline)
    {
        job = CreateJobObjectW(IntPtr.Zero, null);
        Require(job != IntPtr.Zero);
        ExtendedLimit limits = new ExtendedLimit();
        limits.Basic.LimitFlags = 0x8 | 0x100 | 0x200 | 0x2000;
        limits.Basic.ActiveProcessLimit = 1;
        limits.ProcessMemoryLimit = new UIntPtr(MemoryBytes);
        limits.JobMemoryLimit = new UIntPtr(MemoryBytes);
        uint limitSize = (uint)Marshal.SizeOf(typeof(ExtendedLimit));
        Require(SetInformationJobObject(job, 9, ref limits, limitSize));
        ExtendedLimit observed;
        Require(QueryInformationJobObject(job, 9, out observed, limitSize, IntPtr.Zero));
        Require(observed.Basic.LimitFlags == limits.Basic.LimitFlags && observed.Basic.ActiveProcessLimit == 1 &&
            observed.ProcessMemoryLimit.ToUInt64() == MemoryBytes && observed.JobMemoryLimit.ToUInt64() == MemoryBytes);

        IntPtr stdinRead = IntPtr.Zero, stdinWrite = IntPtr.Zero, stdoutRead = IntPtr.Zero, stdoutWrite = IntPtr.Zero;
        IntPtr stderrRead = IntPtr.Zero, stderrWrite = IntPtr.Zero, attributes = IntPtr.Zero;
        IntPtr handleList = IntPtr.Zero, jobList = IntPtr.Zero, environment = IntPtr.Zero, thread = IntPtr.Zero;
        bool initialized = false;
        try
        {
            SecurityAttributes security = new SecurityAttributes { Length = Marshal.SizeOf(typeof(SecurityAttributes)), InheritHandle = 1 };
            Require(CreatePipe(out stdinRead, out stdinWrite, ref security, 0));
            Require(CreatePipe(out stdoutRead, out stdoutWrite, ref security, 0));
            Require(CreatePipe(out stderrRead, out stderrWrite, ref security, 0));
            Require(SetHandleInformation(stdinWrite, 1, 0));
            Require(SetHandleInformation(stdoutRead, 1, 0));
            Require(SetHandleInformation(stderrRead, 1, 0));
            IntPtr attributeBytes = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref attributeBytes);
            Require(attributeBytes.ToInt64() > 0 && attributeBytes.ToInt64() <= 65536);
            attributes = Marshal.AllocHGlobal(attributeBytes);
            Require(InitializeProcThreadAttributeList(attributes, 2, 0, ref attributeBytes));
            initialized = true;
            handleList = Marshal.AllocHGlobal(3 * IntPtr.Size);
            Marshal.WriteIntPtr(handleList, 0, stdinRead);
            Marshal.WriteIntPtr(handleList, IntPtr.Size, stdoutWrite);
            Marshal.WriteIntPtr(handleList, 2 * IntPtr.Size, stderrWrite);
            Require(UpdateProcThreadAttribute(attributes, 0, new IntPtr(0x20002), handleList,
                new IntPtr(3 * IntPtr.Size), IntPtr.Zero, IntPtr.Zero));
            // Windows 10+: assignment is atomic with creation. A supervisor crash
            // cannot leave an unassigned suspended child. No weaker fallback.
            jobList = Marshal.AllocHGlobal(IntPtr.Size);
            Marshal.WriteIntPtr(jobList, job);
            Require(UpdateProcThreadAttribute(attributes, 0, new IntPtr(0x2000d), jobList,
                new IntPtr(IntPtr.Size), IntPtr.Zero, IntPtr.Zero));
            string systemRoot = Environment.GetEnvironmentVariable("SystemRoot");
            Require(!String.IsNullOrEmpty(systemRoot));
            // The JavaScript entry may be inside Electron's virtual app.asar.
            // Win32 requires a physical cwd; this supervisor is always unpacked.
            string cwd = AppDomain.CurrentDomain.BaseDirectory;
            // No credentials, home, PATH, NODE_OPTIONS or caller environment.
            string block = (electron ? "ELECTRON_RUN_AS_NODE=1\0" : "") +
                "PASEO_NODE_ENV=production\0SystemRoot=" + systemRoot + "\0UV_THREADPOOL_SIZE=1\0\0";
            environment = Marshal.StringToHGlobalUni(block);
            StartupInfoEx startup = new StartupInfoEx();
            startup.Info.cb = Marshal.SizeOf(typeof(StartupInfoEx));
            startup.Info.dwFlags = 0x101;
            startup.Info.wShowWindow = 0;
            startup.Info.hStdInput = stdinRead;
            startup.Info.hStdOutput = stdoutWrite;
            startup.Info.hStdError = stderrWrite;
            startup.Attributes = attributes;
            ProcessInformation process;
            Require(CreateProcessW(executable, new StringBuilder(Quote(executable) + " " + Quote(entry)),
                IntPtr.Zero, IntPtr.Zero, true, 0x08080404, environment, cwd, ref startup, out process));
            child = process.Process;
            thread = process.Thread;
            bool assigned;
            Require(IsProcessInJob(child, job, out assigned) && assigned);
            Close(ref stdinRead); Close(ref stdoutWrite); Close(ref stderrWrite);
            Capture stdout = new Capture(), stderr = new Capture();
            FileStream input = TakeStream(ref stdinWrite, FileAccess.Write);
            new Thread(stdout.Read) { IsBackground = true }.Start(TakeStream(ref stdoutRead, FileAccess.Read));
            new Thread(stderr.Read) { IsBackground = true }.Start(TakeStream(ref stderrRead, FileAccess.Read));
            new Thread(() =>
            {
                try { using (input) { input.Write(request, 0, request.Length); } }
                catch { canceled = true; }
                finally { request = null; }
            }) { IsBackground = true }.Start();
            if (canceled || deadline.ElapsedMilliseconds >= DeadlineMs) return "unavailable";
            Require(ResumeThread(thread) != UInt32.MaxValue);
            while (WaitForSingleObject(child, 0) == 258)
            {
                if (canceled || stdout.Failed || stderr.Failed || deadline.ElapsedMilliseconds >= DeadlineMs)
                    return canceled ? "canceled" : "unavailable";
                Thread.Sleep(5);
            }
            Require(WaitForSingleObject(child, 0) == 0);
            uint exitCode;
            Require(GetExitCodeProcess(child, out exitCode));
            while ((!stdout.Done || !stderr.Done) && deadline.ElapsedMilliseconds < DeadlineMs && !canceled)
                Thread.Sleep(1);
            if (canceled) return "canceled";
            if (!stdout.Done || !stderr.Done || stdout.Failed || stderr.Failed) return "unavailable";
            string result = Encoding.ASCII.GetString(stdout.Bytes);
            if (exitCode == 0 && result == "IMAGE_VALIDATION_OK\n") return "valid";
            if (exitCode == 1 && result == "IMAGE_VALIDATION_INVALID\n") return "invalid";
            return "unavailable";
        }
        finally
        {
            Close(ref thread); Close(ref stdinRead); Close(ref stdinWrite);
            Close(ref stdoutRead); Close(ref stdoutWrite); Close(ref stderrRead); Close(ref stderrWrite);
            if (initialized) DeleteProcThreadAttributeList(attributes);
            if (attributes != IntPtr.Zero) Marshal.FreeHGlobal(attributes);
            if (handleList != IntPtr.Zero) Marshal.FreeHGlobal(handleList);
            if (jobList != IntPtr.Zero) Marshal.FreeHGlobal(jobList);
            if (environment != IntPtr.Zero) Marshal.FreeHGlobal(environment);
        }
    }

    private static void StopAndCheck()
    {
        if (job != IntPtr.Zero) Require(TerminateJobObject(job, 0xD00C));
        if (child != IntPtr.Zero) Require(WaitForSingleObject(child, 5000) == 0);
    }

    public static int Main(string[] args)
    {
        string status = "unavailable";
        try
        {
            Require(IntPtr.Size == 8 && args.Length == 3 && (args[2] == "node" || args[2] == "electron"));
            Quote(args[0]); Quote(args[1]);
            Stopwatch deadline = Stopwatch.StartNew();
            new Thread(ReadParent) { IsBackground = true }.Start();
            while (!inputReady && !inputFailed && deadline.ElapsedMilliseconds < DeadlineMs) Thread.Sleep(1);
            if (inputReady && !inputFailed && !canceled)
                status = Execute(args[0], args[1], args[2] == "electron", deadline);
        }
        catch { status = "unavailable"; }
        finally
        {
            try { StopAndCheck(); }
            catch { status = "unavailable"; }
            Close(ref child); Close(ref job);
        }
        // Only a fixed result after checked teardown. Native stderr/request bytes
        // never reach the parent, logs, diagnostics or disk.
        try { Console.Out.WriteLine("{\"status\":\"" + status + "\"}"); }
        catch { return 2; }
        return status == "valid" ? 0 : 1;
    }

    private static void Close(ref IntPtr handle) { if (handle != IntPtr.Zero) { CloseHandle(handle); handle = IntPtr.Zero; } }
    [StructLayout(LayoutKind.Sequential)] private struct SecurityAttributes { public int Length; public IntPtr Descriptor; public int InheritHandle; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct StartupInfo
    {
        public int cb; public IntPtr lpReserved, lpDesktop, lpTitle;
        public uint dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public ushort wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }
    [StructLayout(LayoutKind.Sequential)] private struct StartupInfoEx { public StartupInfo Info; public IntPtr Attributes; }
    [StructLayout(LayoutKind.Sequential)] private struct ProcessInformation { public IntPtr Process, Thread; public uint ProcessId, ThreadId; }
    [StructLayout(LayoutKind.Sequential)] private struct BasicLimit
    {
        public long PerProcessTime, PerJobTime; public uint LimitFlags; public UIntPtr MinimumWorkingSet, MaximumWorkingSet;
        public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)] private struct IoCounters { public ulong ReadOperations, WriteOperations, OtherOperations, ReadBytes, WriteBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)] private struct ExtendedLimit
    {
        public BasicLimit Basic; public IoCounters Io;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr CreateJobObjectW(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref ExtendedLimit info, uint length);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool QueryInformationJobObject(IntPtr job, int infoClass, out ExtendedLimit info, uint length, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool CreatePipe(out IntPtr read, out IntPtr write, ref SecurityAttributes security, uint size);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll")] private static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool CreateProcessW(string application, StringBuilder command, IntPtr processAttributes, IntPtr threadAttributes, bool inheritHandles, uint flags, IntPtr environment, string cwd, ref StartupInfoEx startup, out ProcessInformation process);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern uint WaitForSingleObject(IntPtr handle, uint timeout);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
}
