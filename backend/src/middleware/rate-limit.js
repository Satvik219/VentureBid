// Redis me increment aur expiry ek Lua command me chalti hai. Isse API
// replicas quota share karti hain aur crash se permanent counter nahi banta.
// Redis unavailable ho to login requests fail closed hoti hain.
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/app-error.js';

const incrementScript = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
  return {count, redis.call('PTTL', KEYS[1])}
`;

function createRedisStore(redis, prefix, windowMs) {
  const keyFor = (key) => `venturebid:rate:${prefix}:${key}`;
  return {
    prefix: keyFor(''),
    async increment(key) {
      try {
        const [totalHits, ttl] = await redis.eval(incrementScript, 1, keyFor(key), windowMs);
        return { totalHits, resetTime: new Date(Date.now() + ttl) };
      } catch {
        throw new AppError(503, 'RATE_LIMIT_UNAVAILABLE', 'Try again in a moment.');
      }
    },
    async decrement(key) {
      // Success aur failure dono quota consume karte hain.
      await redis.eval(
        "if redis.call('EXISTS', KEYS[1]) == 1 then redis.call('DECR', KEYS[1]) end",
        1,
        keyFor(key),
      );
    },
    async resetKey(key) {
      await redis.del(keyFor(key));
    },
  };
}

export function createRateLimiter(redis, prefix, windowMs, limit) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    identifier: prefix,
    legacyHeaders: false,
    ...(redis && { store: createRedisStore(redis, prefix, windowMs) }),
    handler(_request, _response, next) {
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests. Try again later.'));
    },
  });
}
