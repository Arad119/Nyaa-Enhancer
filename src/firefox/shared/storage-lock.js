// Runs a read-change-write of stored data one tab at a time. Without it, tabs
// opened together (Open all) read the same old value and the last one to save
// drops what the others added.
export function withStorageLock(name, task) {
  const locks = globalThis.navigator?.locks;
  if (!locks?.request) return task();
  return locks.request(`nyaa-enhancer:${name}`, task);
}
