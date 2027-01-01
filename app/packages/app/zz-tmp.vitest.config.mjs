globalThis.__dirname = process.cwd();
export default (await import("./vitest.config.mts")).default;
