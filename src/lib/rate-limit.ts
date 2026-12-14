interface RateLimitBucket {
  timestamps: number[];
}

const RATE_LIMIT_MAP = new Map<string, RateLimitBucket>();

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now()
): {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
} {
  const windowStart = nowMs - windowMs;

  if (RATE_LIMIT_MAP.size > 2000) {
    for (const [k, bucket] of RATE_LIMIT_MAP.entries()) {
      const fresh = bucket.timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        RATE_LIMIT_MAP.delete(k);
      } else {
        bucket.timestamps = fresh;
      }
    }
  }

  const bucket = RATE_LIMIT_MAP.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? nowMs;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000)
    );
    RATE_LIMIT_MAP.set(key, bucket);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
    };
  }

  bucket.timestamps.push(nowMs);
  RATE_LIMIT_MAP.set(key, bucket);

  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    retryAfterSec: 0,
  };
}

export function resetRateLimits(): void {
  RATE_LIMIT_MAP.clear();
}
