/**
 * Redis client configuration
 * Uses Upstash Redis for serverless-friendly caching
 */
import dotenv from "dotenv";
import { Redis } from "@upstash/redis";
dotenv.config();

if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
  throw new Error(
    "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN environment variables are required",
  );
}

/**
 * Singleton Redis client instance
 * Configured with connection pooling and automatic retries
 */
export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});
