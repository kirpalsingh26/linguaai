import Redis from "ioredis";
import { logger } from "../utils/logger.js";

const redisUrl = process.env.REDIS_URL?.trim();

let redis: Redis | null = null;
let connectionAttempt: Promise<Redis | null> | null = null;
let lastConnectionFailureAt = 0;
let hasLoggedMissingConfig = false;
let hasLoggedConnectionFailure = false;

function createRedisClient(): Redis {
  const client = new Redis(redisUrl as string, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null
  });

  client.on("ready", () => {
    hasLoggedConnectionFailure = false;
  });

  client.on("error", (error) => {
    if (!hasLoggedConnectionFailure) {
      hasLoggedConnectionFailure = true;
      logger.warn("redis_unavailable_fallback_enabled", {
        error: error instanceof Error ? error.message : "unknown"
      });
    }
  });

  return client;
}

async function getRedisClient(): Promise<Redis | null> {
  if (!redisUrl) {
    if (!hasLoggedMissingConfig) {
      hasLoggedMissingConfig = true;
      logger.info("redis_disabled_missing_url");
    }

    return null;
  }

  if (redis?.status === "ready") {
    return redis;
  }

  if (connectionAttempt) {
    return connectionAttempt;
  }

  if (Date.now() - lastConnectionFailureAt < 30_000) {
    return null;
  }

  redis ??= createRedisClient();

  connectionAttempt = redis
    .connect()
    .then(() => redis)
    .catch((error) => {
      lastConnectionFailureAt = Date.now();

      if (!hasLoggedConnectionFailure) {
        hasLoggedConnectionFailure = true;
        logger.warn("redis_unavailable_fallback_enabled", {
          error: error instanceof Error ? error.message : "unknown"
        });
      }

      redis?.disconnect();
      redis = null;
      return null;
    })
    .finally(() => {
      connectionAttempt = null;
    });

  return connectionAttempt;
}

export async function getCache<T>(key: string): Promise<T | null> {
  try {
    const client = await getRedisClient();
    if (!client) return null;

    const value = await client.get(key);
    if (!value) return null;
    return JSON.parse(value) as T;
  } catch (error) {
    logger.warn("redis_get_fallback", {
      error: error instanceof Error ? error.message : "unknown"
    });
    return null;
  }
}

export async function setCache(key: string, data: unknown, ttlSeconds = 3600): Promise<void> {
  try {
    const client = await getRedisClient();
    if (!client) return;

    await client.set(key, JSON.stringify(data), "EX", ttlSeconds);
  } catch (error) {
    logger.warn("redis_set_fallback", {
      error: error instanceof Error ? error.message : "unknown"
    });
  }
}
