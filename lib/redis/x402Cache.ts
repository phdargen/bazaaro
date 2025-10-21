/**
 * x402 service discovery cache layer
 * Assumes cache is always fresh (updated by GitHub Action daily)
 */

import { redis } from "./client";

export interface X402Metadata {
  totalAvailable: number;
  totalInDatabase: number;
  lastUpdated: string;
  walletNetwork: string;
}

// Database service for x402 resources using Redis
class X402ResourceDatabase {
  private readonly RESOURCE_KEY_PREFIX = "x402:resource:";
  private readonly RESOURCE_LIST_KEY = "x402:resources:all";
  private readonly METADATA_KEY = "x402:metadata";

  private getResourceKey(resource: string): string {
    // Use base64 encoding to handle special characters in URLs
    return `${this.RESOURCE_KEY_PREFIX}${Buffer.from(resource).toString("base64")}`;
  }

  async findByResource(resource: string): Promise<X402Resource | null> {
    try {
      const key = this.getResourceKey(resource);
      const data = await redis.get<X402Resource>(key);
      return data;
    } catch (error) {
      console.error(`Error finding resource ${resource}:`, error);
      return null;
    }
  }

  async upsertResource(
    resourceData: Omit<X402Resource, "id" | "createdAt" | "updatedAt">,
  ): Promise<X402Resource> {
    try {
      const key = this.getResourceKey(resourceData.resource);
      const now = new Date();
      const resource: X402Resource = {
        ...resourceData,
        id: key,
        createdAt: now,
        updatedAt: now,
      };

      await redis.set(key, resource);
      await redis.sadd(this.RESOURCE_LIST_KEY, key);

      return resource;
    } catch (error) {
      console.error(`Error upserting resource ${resourceData.resource}:`, error);
      throw error;
    }
  }

  async updateResource(id: string, updates: Partial<X402Resource>): Promise<X402Resource | null> {
    try {
      const existing = await redis.get<X402Resource>(id);
      if (!existing) {
        return null;
      }

      const updated: X402Resource = {
        ...existing,
        ...updates,
        updatedAt: new Date(),
      };

      await redis.set(id, updated);
      return updated;
    } catch (error) {
      console.error(`Error updating resource ${id}:`, error);
      return null;
    }
  }

  async getAllResources(): Promise<X402Resource[]> {
    try {
      const keys = await redis.smembers<string[]>(this.RESOURCE_LIST_KEY);
      if (!keys || keys.length === 0) {
        return [];
      }

      const resources: X402Resource[] = [];
      for (const key of keys) {
        const resource = await redis.get<X402Resource>(key);
        if (resource) {
          resources.push(resource);
        }
      }

      return resources;
    } catch (error) {
      console.error("Error getting all resources:", error);
      return [];
    }
  }

  async saveMetadata(metadata: X402Metadata): Promise<void> {
    try {
      await redis.set(this.METADATA_KEY, metadata);
    } catch (error) {
      console.error("Error saving metadata:", error);
      throw error;
    }
  }

  async getMetadata(): Promise<X402Metadata | null> {
    try {
      return await redis.get<X402Metadata>(this.METADATA_KEY);
    } catch (error) {
      console.error("Error getting metadata:", error);
      return null;
    }
  }
}

export const x402ResourceDb = new X402ResourceDatabase();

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

export interface X402Resource {
  id?: string;
  resource: string;
  description: string;
  costValue: number;
  costCurrency: string;
  costDisplay: string;
  input?: Record<string, unknown>;
  network: string;
  createdAt?: Date;
  updatedAt?: Date;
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
