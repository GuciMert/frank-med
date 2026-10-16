// Small in-memory brake on password guessing. Good enough for a single
// server; behind several instances you'd want @fastify/rate-limit + Redis.

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;

const failures = new Map<string, { count: number; firstAt: number }>();

function key(ip: string, email: string) {
  return `${ip}|${email}`;
}

/** Minutes left on the lock, or 0 if the person may try again. */
export function lockedForMinutes(ip: string, email: string): number {
  const entry = failures.get(key(ip, email));
  if (!entry) return 0;
  const elapsed = Date.now() - entry.firstAt;
  if (elapsed > WINDOW_MS) {
    failures.delete(key(ip, email));
    return 0;
  }
  return entry.count >= MAX_FAILURES ? Math.ceil((WINDOW_MS - elapsed) / 60000) : 0;
}

export function recordFailure(ip: string, email: string) {
  const k = key(ip, email);
  const entry = failures.get(k);
  if (!entry || Date.now() - entry.firstAt > WINDOW_MS) {
    failures.set(k, { count: 1, firstAt: Date.now() });
  } else {
    entry.count++;
  }
}

export function clearFailures(ip: string, email: string) {
  failures.delete(key(ip, email));
}

// Keep the map from growing forever
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of failures) if (now - v.firstAt > WINDOW_MS) failures.delete(k);
}, WINDOW_MS).unref();
