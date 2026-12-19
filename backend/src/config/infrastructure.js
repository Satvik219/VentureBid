// API process Prisma adapter aur ioredis connection reuse karta hai. Pool size
// bounded hai aur readiness dono dependencies ko check karti hai.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { SERVICE_TIMEOUT_MS } from '../constants/security.js';

export function createDatabase(databaseUrl) {
  return new PrismaClient({
    transactionOptions: { maxWait: 5_000, timeout: 10_000 },
    adapter: new PrismaPg({
      connectionString: databaseUrl,
      connectionTimeoutMillis: SERVICE_TIMEOUT_MS,
      statement_timeout: SERVICE_TIMEOUT_MS,
    }),
  });
}

export function createApiRedis(redisUrl) {
  const redis = new Redis(redisUrl, {
    connectTimeout: SERVICE_TIMEOUT_MS,
    commandTimeout: SERVICE_TIMEOUT_MS,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  redis.on('error', () => console.error('Redis connection unavailable'));
  return redis;
}
