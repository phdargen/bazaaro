/**
 * Script to refresh x402 service discovery cache in Redis
 */

import dotenv from "dotenv";

import { CdpEvmWalletProvider } from "@coinbase/agentkit";
import { discoverX402Services } from "../lib/actions/x402/x402Actions";
import { discoverX402ServicesPayAI } from "../lib/actions/x402/discoverPayAI";
import { setCachedServices, x402ResourceDb, type X402Resource } from "../lib/redis/x402Cache";
dotenv.config();

/**
 * Refreshes the x402 services cache by fetching the latest services data
 * and updating the Redis cache with the new information.
 */
async function refreshCache() {
  try {
    console.log("Starting x402 cache refresh...");

    if (!process.env.CDP_API_KEY_ID || !process.env.CDP_API_KEY_SECRET) {
      throw new Error("CDP_API_KEY_ID and CDP_API_KEY_SECRET are required");
    }

    // Initialize wallet provider
    const walletProvider = await CdpEvmWalletProvider.configureWithWallet({
      apiKeyId: process.env.CDP_API_KEY_ID,
      apiKeySecret: process.env.CDP_API_KEY_SECRET,
      walletSecret: process.env.CDP_WALLET_SECRET,
      networkId: process.env.NETWORK_ID || "base-sepolia",
      address: process.env.ADDRESS as `0x${string}` | undefined,
      rpcUrl: process.env.RPC_URL,
    });

    console.log("Wallet provider initialized:", walletProvider.getAddress());

    // Discover all x402 services (no filters)
    const discoveryResult = await discoverX402Services(walletProvider, {});
    const services = JSON.parse(discoveryResult);
    console.log(`Total services from primary discovery: ${services.items.length}`);

    // Discover additional services from PayAI facilitator
    console.log("Discovering services from PayAI facilitator...");
    const payAIResult = await discoverX402ServicesPayAI(walletProvider, "base");
    console.log(`Total services from PayAI: ${payAIResult.total}`);

    // Merge PayAI services with existing services
    if (payAIResult.success && payAIResult.items.length > 0) {
      services.items = [...services.items, ...payAIResult.items];
      console.log(`Total combined services: ${services.items.length}`);
    }

    // Print resource and description for each service
    for (const service of services.items) {
      console.log(`Resource: ${service.resource}`);
      console.log(`Description: ${service.description}`);
    }

    if (!services.success) {
      throw new Error(`Service discovery failed: ${services.message || "Unknown error"}`);
    }

    // Filter out endpoints with specific keywords in their description
    const removeAll = ["questflow", "staging.toolkit.dev", "bazaaro"];
    const originalCount = services.items.length;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    services.items = services.items.filter((service: any) => {
      const description = service.description?.toLowerCase() || "";
      return !removeAll.some(keyword => description.includes(keyword.toLowerCase()));
    });
    const filteredCount = originalCount - services.items.length;
    console.log(
      `   Filtered out ${filteredCount} services based on keywords: ${removeAll.join(", ")}`,
    );

    // Update database with new/updated resources
    console.log("Updating database with x402 resources...");
    let newResources = 0;
    let updatedResources = 0;

    for (const service of services.items) {
      try {
        // Check if resource already exists
        const existingResource = await x402ResourceDb.findByResource(service.resource);

        const resourceData: Omit<X402Resource, "id" | "createdAt" | "updatedAt"> = {
          resource: service.resource,
          description: service.description,
          costValue: service.costValue,
          costCurrency: service.costCurrency,
          costDisplay: service.costDisplay,
          input: service.input,
          network: service.network,
        };

        if (existingResource) {
          // Check if any fields have changed
          const hasChanges =
            existingResource.description !== service.description ||
            existingResource.costValue !== service.costValue ||
            existingResource.costCurrency !== service.costCurrency ||
            existingResource.costDisplay !== service.costDisplay ||
            JSON.stringify(existingResource.input) !== JSON.stringify(service.input);

          if (hasChanges) {
            console.log(`   Updating existing resource: ${service.resource}`);
            await x402ResourceDb.updateResource(existingResource.id!, resourceData);
            updatedResources++;
          } else {
            console.log(`   Resource unchanged: ${service.resource}`);
          }
        } else {
          console.log(`   Adding new resource: ${service.resource}`);
          await x402ResourceDb.upsertResource(resourceData);
          newResources++;
        }
      } catch (error) {
        console.error(`   Error processing resource ${service.resource}:`, error);
      }
    }

    console.log(`✅ Database update complete: ${newResources} new, ${updatedResources} updated`);

    // Get ALL resources from database (not just the ones discovered in this run)
    const allDbResources = await x402ResourceDb.getAllResources();

    // Deduplicate resources by resource URL, keeping the most recently updated one
    const uniqueResourcesMap = new Map();
    for (const resource of allDbResources) {
      const existing = uniqueResourcesMap.get(resource.resource);
      // Keep the resource with the most recent updatedAt timestamp
      if (
        !existing ||
        (resource.updatedAt && existing.updatedAt && resource.updatedAt > existing.updatedAt)
      ) {
        uniqueResourcesMap.set(resource.resource, resource);
      }
    }
    const uniqueResources = Array.from(uniqueResourcesMap.values());
    const dbTotal = uniqueResources.length;

    if (uniqueResources.length < allDbResources.length) {
      console.log(
        `   Removed ${allDbResources.length - uniqueResources.length} duplicate resources (kept most recent)`,
      );
    }

    // Build cache data from all unique database resources
    const cacheData = {
      success: true,
      walletNetwork: services.walletNetwork,
      total: services.total,
      returned: uniqueResources.length,
      items: uniqueResources.map(resource => ({
        resource: resource.resource,
        description: resource.description,
        costValue: resource.costValue,
        costCurrency: resource.costCurrency,
        costDisplay: resource.costDisplay,
        input: resource.input,
        network: resource.network,
      })),
      timestamp: new Date().toISOString(),
    };

    // Store complete database resources in Redis cache
    await setCachedServices(cacheData);

    // Save metadata to database
    const metadata = {
      totalAvailable: services.total,
      totalInDatabase: dbTotal,
      lastUpdated: new Date().toISOString(),
      walletNetwork: services.walletNetwork,
    };
    await x402ResourceDb.saveMetadata(metadata);

    console.log(`✅ Successfully cached ${dbTotal} x402 services (all database resources)`);
    console.log(`   Discovered in this run: ${services.items.length}`);
    console.log(`   Total available on network: ${services.total}`);
    console.log(`   Total in database and cache: ${dbTotal}`);

    process.exit(0);
  } catch (error) {
    console.error("❌ Failed to refresh x402 cache:", error);
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

// Run the refresh
refreshCache();
