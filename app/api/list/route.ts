import { NextRequest, NextResponse } from "next/server";
import { CdpEvmWalletProvider } from "@coinbase/agentkit";
import { discoverX402Services } from "@/lib/actions/x402/x402Actions";
import { ListX402ServicesSchema } from "@/lib/actions/x402/schemas";

/**
 * Initialize WalletProvider for x402 discovery
 *
 * @returns {Promise<CdpEvmWalletProvider>} The WalletProvider instance
 */
async function getWalletProvider(): Promise<CdpEvmWalletProvider> {
  if (!process.env.CDP_API_KEY_ID || !process.env.CDP_API_KEY_SECRET) {
    throw new Error("CDP_API_KEY_ID and CDP_API_KEY_SECRET are required in environment variables");
  }

  // Initialize WalletProvider
  const walletProvider = await CdpEvmWalletProvider.configureWithWallet({
    apiKeyId: process.env.CDP_API_KEY_ID,
    apiKeySecret: process.env.CDP_API_KEY_SECRET,
    walletSecret: process.env.CDP_WALLET_SECRET,
    networkId: process.env.NETWORK_ID || "base-sepolia",
    address: process.env.ADDRESS as `0x${string}` | undefined,
    rpcUrl: process.env.RPC_URL,
  });

  console.log("Wallet address for x402 discovery:", walletProvider.getAddress());

  return walletProvider;
}

/**
 * API endpoint that returns direct x402-discovery results.
 * Lists available x402 services with optional filtering by maximum USDC price.
 *
 * @param request - The Next.js request object
 * @returns JSON response with x402 services discovery results
 */
export async function GET(request: NextRequest) {
  try {
    // Parse query parameters
    const url = new URL(request.url);
    const maxUsdcPriceParam = url.searchParams.get("maxUsdcPrice");

    // Parse and validate the maxUsdcPrice parameter
    let parsedParams: { maxUsdcPrice?: number } = {};

    if (maxUsdcPriceParam) {
      const maxUsdcPrice = parseFloat(maxUsdcPriceParam);
      if (isNaN(maxUsdcPrice) || maxUsdcPrice <= 0) {
        return NextResponse.json(
          { error: "maxUsdcPrice must be a positive number" },
          { status: 400 },
        );
      }
      parsedParams.maxUsdcPrice = maxUsdcPrice;
    }

    // Validate parameters using the existing schema
    const validationResult = ListX402ServicesSchema.safeParse(parsedParams);
    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Invalid parameters",
          details: validationResult.error.issues,
        },
        { status: 400 },
      );
    }

    // Get wallet provider
    const walletProvider = await getWalletProvider();

    // Discover x402 services using the existing function
    const discoveryResult = await discoverX402Services(walletProvider, validationResult.data);

    // Parse the JSON result to return as a proper response object
    const result = JSON.parse(discoveryResult);

    // Return the discovery results
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...result,
    });
  } catch (error) {
    console.error("Error in list API:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}

/**
 * API endpoint that returns direct x402-discovery results via POST.
 * Alternative to GET for clients that need to send complex filtering parameters.
 *
 * @param request - The Next.js request object
 * @returns JSON response with x402 services discovery results
 */
export async function POST(request: NextRequest) {
  try {
    // Parse the request body
    const body = await request.json();
    const { maxUsdcPrice } = body;

    // Validate parameters using the existing schema
    const validationResult = ListX402ServicesSchema.safeParse({ maxUsdcPrice });
    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Invalid parameters",
          details: validationResult.error.issues,
        },
        { status: 400 },
      );
    }

    // Get wallet provider
    const walletProvider = await getWalletProvider();

    // Discover x402 services using the existing function
    const discoveryResult = await discoverX402Services(walletProvider, validationResult.data);

    // Parse the JSON result to return as a proper response object
    const result = JSON.parse(discoveryResult);

    // Return the discovery results
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...result,
    });
  } catch (error) {
    console.error("Error in list API:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
