using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// Acceptance supervisor only. Assign the suspended probe before any child can run.
// The job contains Node, Claude and descendants; the caller removes TEMP only after
// checked job termination and an active-process count of zero.
public static class ClaudeModsAcceptanceJob
{
    [StructLayout(LayoutKind.Sequential)] private struct BasicLimit {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)] private struct IoCounters {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }
    [StructLayout(LayoutKind.Sequential)] private struct ExtendedLimit {
        public BasicLimit BasicLimitInformation;
        public IoCounters IoInfo;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [StructLayout(LayoutKind.Sequential)] private struct Accounting {
        public long TotalUserTime, TotalKernelTime, PeriodUserTime, PeriodKernelTime;
        public uint PageFaultCount, TotalProcesses, ActiveProcesses, TotalTerminatedProcesses;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct Startup {
        public uint cb;
        public string Reserved, Desktop, Title;
        public uint X, Y, XSize, YSize, XCountChars, YCountChars, FillAttribute, Flags;
        public ushort ShowWindow, Reserved2Size;
        public IntPtr Reserved2, Input, Output, Error;
    }
    [StructLayout(LayoutKind.Sequential)] private struct ProcessInformation {
        public IntPtr Process, Thread;
        public uint ProcessId, ThreadId;
    }
    public sealed class Result {
        public uint? ExitCode;
        public bool ExitObserved, TimedOut, CleanupVerified;
        public string ExecutionFailure, CleanupFailure;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref ExtendedLimit value, uint size);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool QueryInformationJobObject(IntPtr job, int infoClass, out ExtendedLimit value, uint size, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool QueryInformationJobObject(IntPtr job, int infoClass, out Accounting value, uint size, IntPtr returned);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool CreateProcess(string application, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity, bool inheritHandles, uint flags, IntPtr environment, string cwd, ref Startup startup, out ProcessInformation process);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern uint WaitForSingleObject(IntPtr handle, uint timeout);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);

    private static void Require(bool condition, string operation) {
        if (!condition) throw new Win32Exception(Marshal.GetLastWin32Error(), operation);
    }
    private static string Quote(string value) {
        if (value.IndexOf('"') >= 0 || value.IndexOf('\0') >= 0 || value.EndsWith("\\")) throw new ArgumentException("Unsafe process argument");
        return "\"" + value + "\"";
    }
    public static void Run(string node, string[] arguments, string cwd, string environmentBlock, uint timeoutMs, Result result) {
        if (result == null) throw new ArgumentNullException("result");
        IntPtr job = IntPtr.Zero, environment = IntPtr.Zero;
        ProcessInformation process = new ProcessInformation();
        bool assigned = false;
        try {
            job = CreateJobObject(IntPtr.Zero, null);
            Require(job != IntPtr.Zero, "CreateJobObject");
            ExtendedLimit limits = new ExtendedLimit();
            limits.BasicLimitInformation.LimitFlags = 0x2000; // KILL_ON_JOB_CLOSE, no breakaway.
            uint size = (uint)Marshal.SizeOf(typeof(ExtendedLimit));
            Require(SetInformationJobObject(job, 9, ref limits, size), "Set job containment");
            ExtendedLimit observed;
            Require(QueryInformationJobObject(job, 9, out observed, size, IntPtr.Zero), "Read job containment");
            if (observed.BasicLimitInformation.LimitFlags != 0x2000) throw new InvalidOperationException("Job limit readback mismatch");
            environment = Marshal.StringToHGlobalUni(environmentBlock);
            StringBuilder command = new StringBuilder(Quote(node));
            foreach (string argument in arguments) command.Append(" ").Append(Quote(argument));
            Startup startup = new Startup();
            startup.cb = (uint)Marshal.SizeOf(typeof(Startup));
            startup.Flags = 1;
            startup.ShowWindow = 0;
            Require(CreateProcess(node, command, IntPtr.Zero, IntPtr.Zero, false, 0x08000404, environment, cwd, ref startup, out process), "Create suspended hidden probe");
            Require(AssignProcessToJobObject(job, process.Process), "Assign probe before resume");
            assigned = true;
            Require(ResumeThread(process.Thread) != UInt32.MaxValue, "Resume probe");
            uint wait = WaitForSingleObject(process.Process, timeoutMs);
            result.TimedOut = wait == 258;
            if (result.TimedOut) {
                Require(TerminateJobObject(job, 0xD00D), "Terminate timed out probe job");
                Require(WaitForSingleObject(process.Process, 5000) == 0, "Wait for probe termination");
            } else Require(wait == 0, "Wait for probe");
            uint exitCode;
            Require(GetExitCodeProcess(process.Process, out exitCode), "Read probe exit");
            // Caller owns this result before Run begins. Cleanup exceptions cannot
            // discard an actual observed exit or turn an unobserved exit into zero.
            result.ExitCode = exitCode;
            result.ExitObserved = true;
        } catch (Exception error) {
            result.ExecutionFailure = error.Message;
            throw;
        } finally {
            try {
                if (process.Process != IntPtr.Zero && !assigned) {
                    Require(TerminateProcess(process.Process, 0xD00E), "Terminate unassigned suspended probe");
                    Require(WaitForSingleObject(process.Process, 5000) == 0, "Wait for unassigned probe");
                }
                if (job != IntPtr.Zero) {
                    Require(TerminateJobObject(job, 0xD00F), "Terminate all probe descendants");
                    Stopwatch cleanup = Stopwatch.StartNew();
                    Accounting accounting;
                    do {
                        Require(QueryInformationJobObject(job, 1, out accounting, (uint)Marshal.SizeOf(typeof(Accounting)), IntPtr.Zero), "Read remaining probe processes");
                        if (accounting.ActiveProcesses == 0) { result.CleanupVerified = true; break; }
                        Thread.Sleep(20);
                    } while (cleanup.ElapsedMilliseconds < 5000);
                    if (!result.CleanupVerified) throw new InvalidOperationException("PROBE_JOB_CLEANUP_UNCONFIRMED");
                }
            } catch (Exception error) {
                result.CleanupVerified = false;
                result.CleanupFailure = error.Message;
                throw;
            } finally {
                if (process.Thread != IntPtr.Zero) CloseHandle(process.Thread);
                if (process.Process != IntPtr.Zero) CloseHandle(process.Process);
                if (job != IntPtr.Zero) CloseHandle(job);
                if (environment != IntPtr.Zero) Marshal.FreeHGlobal(environment);
            }
        }
    }
}
