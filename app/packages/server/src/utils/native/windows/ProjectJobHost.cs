// First-party owned-process launcher. Framework 4.x / C# 5; no package dependencies.
// Win32 contract: https://learn.microsoft.com/windows/win32/procthread/job-objects
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class ProjectJobHost
{
    private const uint CREATE_SUSPENDED = 0x4, CREATE_UNICODE_ENVIRONMENT = 0x400;
    private const uint EXTENDED_STARTUPINFO_PRESENT = 0x80000, CREATE_NO_WINDOW = 0x08000000;
    private const uint KILL_ON_JOB_CLOSE = 0x2000, WAIT_OBJECT_0 = 0;
    private const int MaximumFrame = 1024 * 1024;
    private static readonly JavaScriptSerializer JsonOutput = new JavaScriptSerializer { MaxJsonLength = MaximumFrame };
    private static readonly StreamReader Input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false, true));
    private static readonly StreamWriter Control = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    private static string token;
    private static volatile bool parentGone, stopRequested, protocolFailure;
    private static IntPtr job, process;
    private static bool assigned, exitSent;

    public sealed class Message
    {
        public int v { get; set; }
        public string token { get; set; }
        public string kind { get; set; }
        public string file { get; set; }
        public string commandLine { get; set; }
        public string cwd { get; set; }
        public Dictionary<string, string> environment { get; set; }
        public bool pipedStdio { get; set; }
        public uint parentPid { get; set; }
    }

    private sealed class NativeFailure : Exception
    {
        internal readonly string Operation;
        internal readonly int Code;
        internal NativeFailure(string operation) { Operation = operation; Code = Marshal.GetLastWin32Error(); }
        internal NativeFailure(string operation, int code) { Operation = operation; Code = code; }
    }

    private static void Require(bool ok, string operation)
    {
        if (!ok) throw new NativeFailure(operation);
    }

    private static Message ReadMessage()
    {
        StringBuilder line = new StringBuilder();
        while (true)
        {
            int ch = Input.Read();
            if (ch < 0) return null;
            if (ch == '\n') break;
            if (line.Length >= MaximumFrame) throw new InvalidDataException();
            line.Append((char)ch);
        }
        return new JavaScriptSerializer { MaxJsonLength = MaximumFrame }.Deserialize<Message>(line.ToString());
    }

    private static bool Authenticated(Message message)
    {
        if (message == null || message.v != 1 || message.token == null || message.token.Length != 64) return false;
        int difference = 0;
        for (int i = 0; i < 64; i++) difference |= token[i] ^ message.token[i];
        return difference == 0;
    }

    private static void Send(string name, int pid = 0, long exitCode = 0, string operation = null, int win32 = 0, bool empty = false)
    {
        try
        {
            Control.WriteLine(JsonOutput.Serialize(new { v = 1, token = token, @event = name, pid = pid,
                exitCode = exitCode, operation = operation, win32 = win32, empty = empty, pointerSize = IntPtr.Size }));
        }
        catch (IOException) { parentGone = true; }
    }

    private static void ReadControl()
    {
        try
        {
            while (true)
            {
                Message message = ReadMessage();
                if (message == null) { parentGone = true; return; }
                if (!Authenticated(message) || message.kind != "stop") { protocolFailure = true; return; }
                stopRequested = true;
            }
        }
        catch { protocolFailure = true; }
    }

    private static void ValidateLayouts()
    {
        // Fail before process creation if AnyCPU interop layout does not match Win32/Win64.
        if ((IntPtr.Size != 4 && IntPtr.Size != 8) ||
            Marshal.SizeOf(typeof(STARTUPINFO)) != (IntPtr.Size == 8 ? 104 : 68) ||
            Marshal.SizeOf(typeof(STARTUPINFOEX)) != (IntPtr.Size == 8 ? 112 : 72) ||
            Marshal.SizeOf(typeof(EXTENDED_LIMIT)) != (IntPtr.Size == 8 ? 144 : 112) ||
            Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES)) != (IntPtr.Size == 8 ? 24 : 12) ||
            Marshal.SizeOf(typeof(ACCOUNTING)) != 48)
            throw new InvalidDataException();
    }

    private static string EnvironmentBlock(Dictionary<string, string> environment)
    {
        if (environment == null) throw new InvalidDataException();
        var sorted = new SortedDictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var pair in environment)
        {
            if (String.IsNullOrEmpty(pair.Key) || pair.Key.IndexOfAny(new char[] { '=', '\0' }) >= 0 ||
                pair.Value == null || pair.Value.IndexOf('\0') >= 0) throw new InvalidDataException();
            sorted.Add(pair.Key, pair.Value);
        }
        StringBuilder block = new StringBuilder();
        foreach (var pair in sorted) block.Append(pair.Key).Append('=').Append(pair.Value).Append('\0');
        return block.Append('\0').ToString();
    }

    private static IntPtr InheritedDataHandle(int fd, uint parentPid)
    {
        // Node/libuv's connected stdio pairs are capabilities inherited at helper
        // creation, NOT discoverable-name rendezvous. Validate the pinned CRT table
        // layout and actual server PID before target creation; never reopen a pipe.
        // https://github.com/libuv/libuv/blob/v1.51.0/src/win/process-stdio.c
        STARTUPINFO inherited;
        GetStartupInfoW(out inherited);
        const int count = 6;
        if (parentPid == 0 || fd < 3 || fd > 5 || inherited.lpReserved2 == IntPtr.Zero ||
            inherited.cbReserved2 != 4 + count + count * IntPtr.Size ||
            Marshal.ReadInt32(inherited.lpReserved2) != count ||
            Marshal.ReadByte(inherited.lpReserved2, 4 + fd) != 9) // FOPEN | FPIPE
            throw new InvalidDataException();
        IntPtr handle = Marshal.ReadIntPtr(inherited.lpReserved2, 4 + count + fd * IntPtr.Size);
        uint serverPid;
        Require(GetNamedPipeServerProcessId(handle, out serverPid), "query-data-owner");
        if (serverPid != parentPid) throw new InvalidDataException();
        IntPtr duplicate;
        Require(DuplicateHandle(GetCurrentProcess(), handle, GetCurrentProcess(), out duplicate, 0, true, 2), "duplicate-project-data");
        // Keep no extra data endpoint open in the helper: target EOF must propagate.
        CloseHandle(handle);
        return duplicate;
    }

    private static void Launch(Message launch)
    {
        if (String.IsNullOrEmpty(launch.file) || !Path.IsPathRooted(launch.file) ||
            String.IsNullOrEmpty(launch.cwd) || !Path.IsPathRooted(launch.cwd) ||
            String.IsNullOrEmpty(launch.commandLine) || launch.commandLine.Length >= 32767 ||
            launch.commandLine.IndexOf('\0') >= 0 || launch.file.IndexOf('\0') >= 0 || launch.cwd.IndexOf('\0') >= 0)
            throw new InvalidDataException();

        job = CreateJobObjectW(IntPtr.Zero, null); // Unnamed, non-inheritable, never exposed to target.
        Require(job != IntPtr.Zero, "create-job");
        EXTENDED_LIMIT limits = new EXTENDED_LIMIT();
        limits.Basic.LimitFlags = KILL_ON_JOB_CLOSE; // Neither breakaway flag is enabled.
        Require(SetInformationJobObject(job, 9, ref limits, (uint)Marshal.SizeOf(typeof(EXTENDED_LIMIT))), "limit-job");

        IntPtr attributes = IntPtr.Zero, handleList = IntPtr.Zero, jobList = IntPtr.Zero, environment = IntPtr.Zero;
        IntPtr output = IntPtr.Zero, input = IntPtr.Zero, errorOutput = IntPtr.Zero, thread = IntPtr.Zero;
        bool attributesInitialized = false;
        try
        {
            var security = new SECURITY_ATTRIBUTES { Length = Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES)), InheritHandle = 1 };
            bool piped = launch.pipedStdio;
            if (piped)
            {
                input = InheritedDataHandle(3, launch.parentPid);
                output = InheritedDataHandle(4, launch.parentPid);
                errorOutput = InheritedDataHandle(5, launch.parentPid);
            }
            else
            {
                input = CreateFileW("NUL", 0x80000000, 3, ref security, 3, 0, IntPtr.Zero);
                Require(input != new IntPtr(-1), "open-project-input");
                // Default project bytes use helper stderr; helper stdin/stdout remain private control.
                Require(DuplicateHandle(GetCurrentProcess(), GetStdHandle(-12), GetCurrentProcess(), out output, 0, true, 2), "duplicate-project-output");
            }
            IntPtr size = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref size);
            if (size.ToInt64() <= 0 || size.ToInt64() > 65536) throw new InvalidDataException();
            attributes = Marshal.AllocHGlobal(size);
            Require(InitializeProcThreadAttributeList(attributes, 2, 0, ref size), "initialize-attributes");
            attributesInitialized = true;
            int handleCount = piped ? 3 : 2;
            handleList = Marshal.AllocHGlobal(handleCount * IntPtr.Size);
            Marshal.WriteIntPtr(handleList, 0, input);
            Marshal.WriteIntPtr(handleList, IntPtr.Size, output);
            if (piped) Marshal.WriteIntPtr(handleList, 2 * IntPtr.Size, errorOutput);
            Require(UpdateProcThreadAttribute(attributes, 0, new IntPtr(0x20002), handleList,
                new IntPtr(handleCount * IntPtr.Size), IntPtr.Zero, IntPtr.Zero), "restrict-inheritance");
            // PROC_THREAD_ATTRIBUTE_JOB_LIST (Windows 10+): assignment occurs as part of creation,
            // eliminating an unowned suspended-child window if this helper dies. Never fall back.
            // https://learn.microsoft.com/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute
            jobList = Marshal.AllocHGlobal(IntPtr.Size);
            Marshal.WriteIntPtr(jobList, job);
            Require(UpdateProcThreadAttribute(attributes, 0, new IntPtr(0x2000d), jobList,
                new IntPtr(IntPtr.Size), IntPtr.Zero, IntPtr.Zero), "assign-at-creation");
            STARTUPINFOEX startup = new STARTUPINFOEX();
            startup.Info.cb = Marshal.SizeOf(typeof(STARTUPINFOEX));
            startup.Info.dwFlags = 0x100; // STARTF_USESTDHANDLES
            startup.Info.hStdInput = input;
            startup.Info.hStdOutput = output;
            startup.Info.hStdError = piped ? errorOutput : output;
            startup.Attributes = attributes;
            environment = Marshal.StringToHGlobalUni(EnvironmentBlock(launch.environment));
            PROCESS_INFORMATION created;
            Require(CreateProcessW(launch.file, new StringBuilder(launch.commandLine), IntPtr.Zero, IntPtr.Zero, true,
                CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW,
                environment, launch.cwd, ref startup, out created), "create-process");
            process = created.Process;
            thread = created.Thread;
            bool inJob;
            Require(IsProcessInJob(process, job, out inJob), "verify-job-ownership");
            if (!inJob) throw new InvalidDataException();
            assigned = true;
            if (!parentGone && !stopRequested && !protocolFailure)
                Require(ResumeThread(thread) != UInt32.MaxValue, "resume-process");
            Send("started", unchecked((int)created.ProcessId));
        }
        finally
        {
            if (thread != IntPtr.Zero) CloseHandle(thread);
            if (input != IntPtr.Zero && input != new IntPtr(-1)) CloseHandle(input);
            if (output != IntPtr.Zero) CloseHandle(output);
            if (errorOutput != IntPtr.Zero) CloseHandle(errorOutput);
            if (attributesInitialized) DeleteProcThreadAttributeList(attributes);
            if (attributes != IntPtr.Zero) Marshal.FreeHGlobal(attributes);
            if (handleList != IntPtr.Zero) Marshal.FreeHGlobal(handleList);
            if (jobList != IntPtr.Zero) Marshal.FreeHGlobal(jobList);
            if (environment != IntPtr.Zero) Marshal.FreeHGlobal(environment);
        }
    }

    private static uint ActiveProcesses()
    {
        if (job == IntPtr.Zero) return 0; // No job/target was ever created.
        ACCOUNTING accounting;
        Require(QueryInformationJobObject(job, 1, out accounting, (uint)Marshal.SizeOf(typeof(ACCOUNTING)), IntPtr.Zero), "query-job");
        return accounting.ActiveProcesses;
    }

    private static void ReportExit()
    {
        if (process == IntPtr.Zero || exitSent || WaitForSingleObject(process, 0) != WAIT_OBJECT_0) return;
        uint code;
        Require(GetExitCodeProcess(process, out code), "query-process-exit");
        exitSent = true;
        Send("exit", exitCode: code);
    }

    private static void StopAll()
    {
        if (process != IntPtr.Zero && !assigned && WaitForSingleObject(process, 0) != WAIT_OBJECT_0)
        {
            // Ownership verification failed: the process is still suspended and cannot have descendants.
            Require(TerminateProcess(process, 1), "terminate-suspended-process");
            Require(WaitForSingleObject(process, 10000) == WAIT_OBJECT_0, "wait-suspended-process");
        }
        if (ActiveProcesses() != 0)
        {
            Require(TerminateJobObject(job, 1), "terminate-job");
            Stopwatch deadline = Stopwatch.StartNew();
            while (ActiveProcesses() != 0)
            {
                if (deadline.ElapsedMilliseconds >= 10000) throw new NativeFailure("wait-empty-job", 258);
                Thread.Sleep(10);
            }
        }
        // Job accounting can reach zero before the leader's process handle becomes signalled.
        // Preserve the public exit-before-close contract as well as proving the entire job empty.
        if (process != IntPtr.Zero)
        {
            uint result = WaitForSingleObject(process, 10000);
            if (result != WAIT_OBJECT_0)
                throw new NativeFailure("wait-process-exit", result == 258 ? 258 : Marshal.GetLastWin32Error());
        }
        ReportExit();
    }

    public static int Main()
    {
        try
        {
            ValidateLayouts();
            Message launch = ReadMessage();
            if (launch == null) return 1;
            token = launch.token;
            if (token == null || token.Length != 64 || launch.v != 1 || launch.kind != "launch") return 1;
            foreach (char ch in token) if (!(ch >= '0' && ch <= '9') && !(ch >= 'a' && ch <= 'f')) return 1;
            new Thread(ReadControl) { IsBackground = true }.Start();
            try { Launch(launch); }
            catch (Exception error)
            {
                NativeFailure failure = error as NativeFailure;
                try
                {
                    StopAll();
                    Send("failed", operation: failure == null ? "invalid-launch" : failure.Operation,
                        win32: failure == null ? 0 : failure.Code, empty: true);
                    return 1;
                }
                catch (NativeFailure cleanup)
                {
                    Send("failed", operation: cleanup.Operation, win32: cleanup.Code);
                    // Keep ownership for a subsequent Stop, instead of closing an unconfirmed handle.
                }
            }
            while (true)
            {
                if (stopRequested || parentGone || protocolFailure)
                {
                    stopRequested = false;
                    try
                    {
                        StopAll();
                        if (protocolFailure) Send("failed", operation: "control-protocol", empty: true);
                        else if (!parentGone) Send("stopped", empty: true);
                        return protocolFailure ? 1 : 0;
                    }
                    catch (NativeFailure failure)
                    {
                        Send("failed", operation: failure.Operation, win32: failure.Code);
                        if (parentGone || protocolFailure) return 2; // Closing the job still enforces kill-on-close; no success ack.
                    }
                }
                ReportExit(); // A leader exit never releases the job or implies empty descendants.
                Thread.Sleep(10);
            }
        }
        catch { return 2; } // No untrusted/native exception text is emitted onto either channel.
        finally
        {
            if (process != IntPtr.Zero) CloseHandle(process);
            if (job != IntPtr.Zero) CloseHandle(job);
        }
    }

    [StructLayout(LayoutKind.Sequential)] private struct SECURITY_ATTRIBUTES { public int Length; public IntPtr Descriptor; public int InheritHandle; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct STARTUPINFO
    {
        public int cb; public IntPtr lpReserved, lpDesktop, lpTitle;
        public uint dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public ushort wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }
    [StructLayout(LayoutKind.Sequential)] private struct STARTUPINFOEX { public STARTUPINFO Info; public IntPtr Attributes; }
    [StructLayout(LayoutKind.Sequential)] private struct PROCESS_INFORMATION { public IntPtr Process, Thread; public uint ProcessId, ThreadId; }
    [StructLayout(LayoutKind.Sequential)] private struct BASIC_LIMIT
    {
        public long PerProcessTime, PerJobTime; public uint LimitFlags; public UIntPtr MinimumWorkingSet, MaximumWorkingSet;
        public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)] private struct IO_COUNTERS { public ulong ReadOperations, WriteOperations, OtherOperations, ReadBytes, WriteBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)] private struct EXTENDED_LIMIT
    {
        public BASIC_LIMIT Basic; public IO_COUNTERS Io;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [StructLayout(LayoutKind.Sequential)] private struct ACCOUNTING
    {
        public long UserTime, KernelTime, PeriodUserTime, PeriodKernelTime;
        public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr CreateJobObjectW(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetInformationJobObject(IntPtr job, int informationClass, ref EXTENDED_LIMIT information, uint length);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool QueryInformationJobObject(IntPtr job, int informationClass, out ACCOUNTING information, uint length, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, uint flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll")] private static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool CreateProcessW(string application, StringBuilder command, IntPtr processAttributes, IntPtr threadAttributes, bool inherit, uint flags, IntPtr environment, string directory, ref STARTUPINFOEX startup, out PROCESS_INFORMATION process);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool DuplicateHandle(IntPtr sourceProcess, IntPtr source, IntPtr targetProcess, out IntPtr target, uint access, bool inherit, uint options);
    [DllImport("kernel32.dll")] private static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll")] private static extern IntPtr GetStdHandle(int handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern void GetStartupInfoW(out STARTUPINFO startup);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetNamedPipeServerProcessId(IntPtr handle, out uint serverPid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr CreateFileW(string name, uint access, uint share, ref SECURITY_ATTRIBUTES security, uint creation, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool CloseHandle(IntPtr handle);
}
