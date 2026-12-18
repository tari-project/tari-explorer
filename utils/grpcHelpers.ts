export const DEFAULT_MAX_GRPC_STREAM_ITEMS = 10_000;

function resolveDefaultMaxItems(): number {
  const raw = process.env.TARI_MAX_GRPC_STREAM_ITEMS;
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_MAX_GRPC_STREAM_ITEMS;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return DEFAULT_MAX_GRPC_STREAM_ITEMS;
  }
  return parsed;
}

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/**
 * Type guard to check if a value is an AsyncIterable
 */
export function isAsyncIterable(value: any): value is AsyncIterable<any> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof value[Symbol.asyncIterator] === "function"
  );
}

/**
 * Collects values from an AsyncIterable into an array with a defensive item cap
 * so an unbounded or misbehaving gRPC stream cannot exhaust Node.js heap memory.
 */
export async function collectAsyncIterable<T>(
  asyncIterable: AsyncIterable<T>,
  maxItems: number = resolveDefaultMaxItems(),
): Promise<T[]> {
  if (!isAsyncIterable(asyncIterable)) {
    throw new TypeError("Expected an AsyncIterable gRPC stream");
  }
  if (!Number.isInteger(maxItems) || maxItems < 0) {
    throw new RangeError(
      `maxItems must be a non-negative integer, got ${String(maxItems)}`,
    );
  }

  const results: T[] = [];
  const iterator = asyncIterable[Symbol.asyncIterator]();
  let exceededCap = false;

  try {
    while (true) {
      const step = await iterator.next();
      if (step.done) {
        break;
      }
      if (results.length >= maxItems) {
        exceededCap = true;
        throw new RangeError(
          `gRPC stream exceeded maximum buffered item limit (${maxItems})`,
        );
      }
      results.push(step.value);
    }
  } finally {
    if (exceededCap && typeof iterator.return === "function") {
      try {
        await iterator.return();
      } catch {
        // Ignore secondary stream-cancellation errors while propagating RangeError.
      }
    }
  }

  return results;
}

/**
 * Helper function that automatically handles both Promise and AsyncIterable return types.
 * Supports direct AsyncIterables as well as Promises that resolve to an AsyncIterable.
 */
export async function handleGrpcResult<T>(
  result: Promise<T> | Promise<AsyncIterable<T>> | AsyncIterable<T>,
  maxItems?: number,
): Promise<T | T[]> {
  if (isAsyncIterable(result)) {
    return await collectAsyncIterable(result, maxItems);
  }
  const resolved = isPromiseLike<T | AsyncIterable<T>>(result)
    ? await result
    : result;
  if (isAsyncIterable(resolved)) {
    return await collectAsyncIterable(resolved, maxItems);
  }
  return resolved;
}
