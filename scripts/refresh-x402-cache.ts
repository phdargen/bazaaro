/**
 * Script to refresh x402 service discovery cache in Redis
 */

import dotenv from "dotenv";

import { CdpEvmWalletProvider } from "@coinbase/agentkit";
import { discoverX402Services } from "../lib/actions/x402/x402Actions";
import { setCachedServices } from "../lib/redis/x402Cache";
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

    if (!services.success) {
      throw new Error(`Service discovery failed: ${services.message || "Unknown error"}`);
    }

    // Store in Redis cache
    await setCachedServices(services);

    console.log(`✅ Successfully cached ${services.items.length} x402 services`);
    console.log(`   Network: ${services.walletNetwork}`);
    console.log(`   Total available: ${services.total}`);
    console.log(`   Returned: ${services.returned}`);

    process.exit(0);
  } catch (error) {
    console.error("❌ Failed to refresh x402 cache:", error);
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

// Run the refresh
refreshCache();
