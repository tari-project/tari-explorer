const MAX_TCP_PORT = 65_535;
const DECIMAL_UINT_RE = /^\d+$/;
const SIGNED_NUMERIC_RE = /^[+-]?\d+(?:\.\d+)?$/;

/**
 * Normalize a PORT setting into a valid TCP port (0..65535), a Windows/Unix
 * named pipe string, or `false` when the value is an out-of-range numeric port.
 */
export function normalizePort(val: string): number | string | false {
  const trimmed = val.trim();
  if (trimmed === "") {
    return false;
  }

  if (DECIMAL_UINT_RE.test(trimmed)) {
    const port = Number(trimmed);
    if (Number.isSafeInteger(port) && port >= 0 && port <= MAX_TCP_PORT) {
      return port;
    }
    return false;
  }

  // Reject negative, signed, or fractional numbers rather than treating them
  // as named pipes or letting parseInt truncate trailing characters.
  if (SIGNED_NUMERIC_RE.test(trimmed)) {
    return false;
  }

  return trimmed;
}
