/**
 * Per-user in-memory sliding-window rate limiter for the financial advisor chat API.
 * Note: For multi-instance / horizontally scaled deployments, replace this backing store
 * with a shared store such as Redis/Upstash or a Postgres table.
 */

interface RateLimitWindow {
  limit: number;
  windowMs: number;
}

const CHAT_RATE_LIMIT_WINDOWS: RateLimitWindow[] = [
  { limit: 15, windowMs: 5 * 60 * 1000 }, // 15 requests per 5 minutes
  { limit: 60, windowMs: 60 * 60 * 1000 }, // 60 requests per hour
];

const MAX_WINDOW_MS = Math.max(...CHAT_RATE_LIMIT_WINDOWS.map((w) => w.windowMs));
const MAX_TRACKED_USERS = 10_000;

const userTimestamps = new Map<string, number[]>();
let lastPruneAt = 0;

function pruneStaleEntries(now: number) {
  if (now - lastPruneAt < 60_000 && userTimestamps.size < MAX_TRACKED_USERS) {
    return;
  }
  lastPruneAt = now;
  const cutoff = now - MAX_WINDOW_MS;
  for (const [key, timestamps] of userTimestamps.entries()) {
    const recent = timestamps.filter((ts) => ts > cutoff);
    if (recent.length === 0) {
      userTimestamps.delete(key);
    } else {
      userTimestamps.set(key, recent);
    }
  }
}

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export function checkChatRateLimit(userId: string): RateLimitResult {
  const now = Date.now();
  pruneStaleEntries(now);

  const cutoff = now - MAX_WINDOW_MS;
  const recent = (userTimestamps.get(userId) ?? []).filter((ts) => ts > cutoff);

  let maxRetryAfterMs = 0;
  for (const { limit, windowMs } of CHAT_RATE_LIMIT_WINDOWS) {
    const windowStart = now - windowMs;
    const inWindow = recent.filter((ts) => ts > windowStart);
    if (inWindow.length >= limit) {
      const oldestInWindow = inWindow[0];
      const retryMs = Math.max(1000, oldestInWindow + windowMs - now);
      if (retryMs > maxRetryAfterMs) {
        maxRetryAfterMs = retryMs;
      }
    }
  }

  if (maxRetryAfterMs > 0) {
    userTimestamps.set(userId, recent);
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(maxRetryAfterMs / 1000),
    };
  }

  recent.push(now);
  userTimestamps.set(userId, recent);
  return { allowed: true };
}
