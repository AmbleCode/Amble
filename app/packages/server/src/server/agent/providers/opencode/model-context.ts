/** Context limits belong to one live server generation and one directory. */
export class OpenCodeModelContextCache {
  private readonly generations = new WeakMap<
    object,
    Map<string, Promise<ReadonlyMap<string, number>>>
  >();

  remember(generation: object, directory: string, limits: ReadonlyMap<string, number>): void {
    this.store(this.directories(generation), directory, Promise.resolve(new Map(limits)));
  }

  get(
    generation: object,
    directory: string,
    load: () => Promise<ReadonlyMap<string, number>>,
  ): Promise<ReadonlyMap<string, number>> {
    const directories = this.directories(generation);
    const cached = directories.get(directory);
    if (cached) {
      this.store(directories, directory, cached);
      return cached;
    }
    const pending = load().catch((error) => {
      if (directories.get(directory) === pending) directories.delete(directory);
      throw error;
    });
    this.store(directories, directory, pending);
    return pending;
  }

  private store(
    directories: Map<string, Promise<ReadonlyMap<string, number>>>,
    directory: string,
    value: Promise<ReadonlyMap<string, number>>,
  ): void {
    directories.delete(directory);
    directories.set(directory, value);
    // Long-lived servers can visit many worktrees. Sessions keep their own
    // immutable snapshot; evicting inactive metadata never changes their usage.
    if (directories.size > 64) directories.delete(directories.keys().next().value!);
  }

  invalidate(generation: object): void {
    this.generations.delete(generation);
  }

  private directories(generation: object): Map<string, Promise<ReadonlyMap<string, number>>> {
    let directories = this.generations.get(generation);
    if (!directories) {
      directories = new Map();
      this.generations.set(generation, directories);
    }
    return directories;
  }
}
