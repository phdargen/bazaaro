/**
 * x402 service discovery cache layer
 * Assumes cache is always fresh (updated by GitHub Action daily)
 */

import { redis } from "./client";

const CACHE_KEY = "x402:services";

export interface CachedService {
  resource: string;
  description: string;
  costValue: number;
  costCurrency: string;
  costDisplay: string;
  input?: Record<string, unknown>;
  network: string;
}

export interface CachedServicesData {
  success: boolean;
  walletNetwork: string;
  total: number;
  returned: number;
  items: CachedService[];
  timestamp: string;
}

/**
 * Get cached x402 services from Redis
 * Assumes cache is always fresh and valid
 *
 * @returns Cached services data or null if not found
 */
export async function getCachedServices(): Promise<CachedServicesData | null> {
  try {
    const data = await redis.get<CachedServicesData>(CACHE_KEY);
    return data;
  } catch (error) {
    console.error("Error fetching cached services from Redis:", error);
    return null;
  }
}

/**
 * Store x402 services in Redis cache
 *
 * @param services - The services data to cache
 */
export async function setCachedServices(services: CachedServicesData): Promise<void> {
  try {
    // Add timestamp when storing
    const dataWithTimestamp = {
      ...services,
      timestamp: new Date().toISOString(),
    };
    await redis.set(CACHE_KEY, dataWithTimestamp);
    console.log(`Successfully cached ${services.items.length} x402 services`);
  } catch (error) {
    console.error("Error storing services in Redis cache:", error);
    throw error;
  }
}
