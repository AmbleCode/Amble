declare module "cross-spawn" {
  import type { ChildProcess, SpawnOptions } from "node:child_process";
  const spawn: (command: string, args: string[], options: SpawnOptions) => ChildProcess;
  export default spawn;
}
