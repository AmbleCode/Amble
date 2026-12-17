// Fixed-window rate limiter for blind rooms mailbox (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/mailbox/src/rates.mjs (MIT, Copyright (c) 2026 Hermes Conduit).
interface Bucket {
  count: number;
  resetAt: number;
}

export class RateLimits {
  private readonly buckets = new Map<string, Bucket>();
  private sweptAt = 0;

  constructor(readonly maxBuckets = Number.POSITIVE_INFINITY) {}

  take(key: string, maximum: number, windowMs: number, now = Date.now()): boolean {
    const full = this.buckets.size >= this.maxBuckets;
    if ((full || this.buckets.size > 10_000) && now - this.sweptAt > (full ? 5_000 : 30_000)) {
      this.sweptAt = now;
      for (const [seen, bucket] of this.buckets) {
        if (bucket.resetAt <= now) this.buckets.delete(seen);
      }
    }
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && this.buckets.size >= this.maxBuckets) return true;
      bucket = { count: 0, resetAt: now + windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;
    return bucket.count <= maximum;
  }

  exceeded(key: string, maximum: number, now = Date.now()): boolean {
    const bucket = this.buckets.get(key);
    return Boolean(bucket && bucket.resetAt > now && bucket.count >= maximum);
  }
}
