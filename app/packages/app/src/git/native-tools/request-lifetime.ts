/** A view owns delivery, never authorization or the lifetime of a host Git process. */
export function createGitRequestLifetime() {
  let epoch = 0;
  let active = false;
  let disposed = false;
  return {
    activate() {
      if (!disposed) active = true;
    },
    pause() {
      active = false;
      epoch += 1;
    },
    begin() {
      const token = ++epoch;
      return { current: () => active && !disposed && epoch === token };
    },
    dispose() {
      disposed = true;
      active = false;
      epoch += 1;
    },
  };
}
