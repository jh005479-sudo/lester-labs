import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from "node:fs";

// Release jobs supply a trusted, read-only directory tree. Open the leaf once,
// without following links or waiting on FIFOs, and limit reads to its initial size.
export function readRegularFile(path, label, maximumBytes, { minimumBytes = 0, skipOversized = false } = {}) {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 0 || !constants.O_NOFOLLOW || !constants.O_NONBLOCK) {
    throw new Error("A byte limit and no-follow, nonblocking file support are required.");
  }
  let descriptor;
  try {
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const before = fstatSync(descriptor, { bigint: true });
    if (!before.isFile() || before.nlink !== 1n) {
      throw new Error(`${label} must be a regular non-symlink file with one link.`);
    }
    if (skipOversized && before.size > maximumBytes) return null;
    if (before.size < minimumBytes || before.size > maximumBytes) {
      throw new Error(`${label} is empty or exceeds its reviewed byte limit.`);
    }
    const bytes = Buffer.alloc(Number(before.size));
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(descriptor, bytes, offset, bytes.length - offset, offset);
      if (count === 0) throw new Error(`${label} was truncated while reading.`);
      offset += count;
    }
    const after = lstatSync(path, { bigint: true });
    if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size ||
        before.ctimeNs !== after.ctimeNs || before.mtimeNs !== after.mtimeNs || after.nlink !== 1n) {
      throw new Error(`${label} changed while reading.`);
    }
    return bytes;
  } catch (error) {
    if (error.code === "ELOOP") throw new Error(`${label} must be a regular non-symlink file.`);
    throw error;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}
