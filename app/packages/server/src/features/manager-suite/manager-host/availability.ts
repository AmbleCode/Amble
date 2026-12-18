/**
 * Owner decision for 0.2.6: only a development daemon runs Manager. Elsewhere no queue is
 * handed to Manager, so its host is never created: it is not advertised, requests answer
 * MANAGER_UNAVAILABLE, approved work does not dispatch and saved Manager files stay untouched.
 */
export function managerTaskQueue<Queue>(
  isDev: boolean | undefined,
  queue: Queue,
): Queue | undefined {
  return isDev === true ? queue : undefined;
}
