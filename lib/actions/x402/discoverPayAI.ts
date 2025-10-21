import type { WalletProvider } from "@coinbase/agentkit";
import { formatUnits } from "viem";

// USDC on Base
const BASE_USDC_ASSET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const USDC_DECIMALS = 6;

/**
 * PayAI Discovery Response Types
 */
interface PayAIAccept {
  asset: string;
  extra: {
    name: string;
    version: string;
    feePayer?: string;
  };
  payTo: string;
  scheme: string;
  network: string;
  mimeType: string;
  resource: string;
  description: string;
  outputSchema?: {
    input?: {
      type: string;
      method?: string;
      bodyType?: string;
      bodyFields?: Record<string, unknown>;
      discoverable?: boolean;
    };
    output?: Record<string, unknown>;
  };
  maxAmountRequired: string;
  maxTimeoutSeconds: number;
}

interface PayAIItem {
  accepts: PayAIAccept[];
  lastUpdated: string;
  metadata: Record<string, unknown>;
  resource: string;
  type: string;
  x402Version: number;
}

interface PayAIResponse {
  items: PayAIItem[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
  };
  x402Version: number;
}

/**
 * Discover x402 services from the PayAI facilitator network
 *
 * @param _walletProvider - The wallet provider (unused, kept for API consistency)
 * @param network - The network to filter by (e.g., "base")
 * @returns Promise with formatted services data
 */
export async function discoverX402ServicesPayAI(
  _walletProvider: WalletProvider,
  network = "base",
): Promise<{
  success: boolean;
  items: Array<{
    resource: string;
    description: string;
    costValue: number;
    costCurrency: string;
    costDisplay: string;
    network: string;
    input?: unknown;
  }>;
  total: number;
}> {
  try {
    const response = await fetch("https://facilitator.payai.network/discovery/resources");

    if (!response.ok) {
      throw new Error(`PayAI discovery failed: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as PayAIResponse;

    if (!data.items || !Array.isArray(data.items)) {
      throw new Error("Invalid response format from PayAI discovery");
    }

    // Filter and transform items
    const filteredItems = data.items
      .map(item => {
        // Find accept that matches network AND USDC asset filter
        const matchingAccept = item.accepts.find(
          accept => accept.network === network && accept.asset === BASE_USDC_ASSET,
        );

        if (!matchingAccept) {
          return null;
        }

        // Convert from atomic units to whole units using viem
        const costValue = Number(
          formatUnits(BigInt(matchingAccept.maxAmountRequired), USDC_DECIMALS),
        );
        const costCurrency = "USDC";
        const costDisplay = `${costValue} USDC on ${network} network`;

        return {
          resource: item.resource,
          description: matchingAccept.description || "",
          costValue,
          costCurrency,
          costDisplay,
          network: matchingAccept.network,
          ...(matchingAccept.outputSchema?.input && {
            input: matchingAccept.outputSchema.input,
          }),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      success: true,
      items: filteredItems,
      total: filteredItems.length,
    };
  } catch (error) {
    console.error("Failed to discover x402 services from PayAI:", error);
    return {
      success: false,
      items: [],
      total: 0,
    };
  }
}
