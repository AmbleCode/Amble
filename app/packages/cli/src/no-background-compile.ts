// Node can hang forever on exit when a V8 background compile is waiting for the main thread to
// collect garbage (nodejs/node#54918). Every CLI command ends in an exit, so the CLI keeps V8 from
// starting those compiles. V8 fixes its compile threads when the process starts, so
// --no-concurrent-recompilation has no effect from here: the two optimizing compilers are turned off
// instead. Only jobs queued while Node itself was starting can still run in the background, and they
// are long finished by the time a command exits. The daemon a command starts is not affected.
// Remove once the Node and Electron we ship include nodejs/node#66171.
import v8 from "node:v8";

export function disableBackgroundCompiles(): void {
  for (const flag of ["--no-concurrent-sparkplug", "--no-maglev", "--no-turbofan"]) {
    v8.setFlagsFromString(flag);
  }
}
