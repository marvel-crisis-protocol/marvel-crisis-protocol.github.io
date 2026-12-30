const MAX_UINT32 = 0x100000000;

export function randomInt(min, max) {
  let lo;
  let hi;
  if (max === undefined) {
    lo = 0;
    hi = min;
  } else {
    lo = min;
    hi = max;
  }
  if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi)) {
    throw new RangeError("randomInt bounds must be safe integers.");
  }
  const range = hi - lo;
  if (range <= 0 || range > MAX_UINT32) {
    throw new RangeError("randomInt range must be between 1 and 2^32.");
  }
  if (range === 1) return lo;
  const limit = MAX_UINT32 - (MAX_UINT32 % range);
  const buf = new Uint32Array(1);
  let value;
  do {
    globalThis.crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return lo + (value % range);
}

export function randomUUID() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return (
    hex.slice(0, 8) +
    "-" +
    hex.slice(8, 12) +
    "-" +
    hex.slice(12, 16) +
    "-" +
    hex.slice(16, 20) +
    "-" +
    hex.slice(20)
  );
}

export default { randomInt, randomUUID };
