import { NextRequest, NextResponse } from "next/server";
import { AgentKit, CdpEvmWalletProvider } from "@coinbase/agentkit";
import { x402ActionProvider } from "@/lib/actions/x402";
import { createX402AggregatorRunner } from "@/lib/agents/x402-aggregator";
import { getCachedServices } from "@/lib/redis/x402Cache";
import dotenv from "dotenv";
dotenv.config();

// Calculate budget based on profit margin (default 20%)
const ENDPOINT_PRICE = parseFloat(process.env.NEXT_PUBLIC_SOLVE_TASK_PRICE || "1.00");
const PROFIT_MARGIN = parseFloat(process.env.PROFIT_MARGIN || "0.20");
const BUDGET = ENDPOINT_PRICE * (1 - PROFIT_MARGIN);

/**
 * Initialize AgentKit instance
 *
 * @returns {Promise<AgentKit>} The AgentKit instance
 */
async function getAgentKit(): Promise<AgentKit> {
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
  console.log("wallet address:", walletProvider.getAddress());

  // Initialize AgentKit with action providers
  const agentkit = await AgentKit.from({
    walletProvider,
    actionProviders: [...x402ActionProvider()],
  });

  return agentkit;
}

/**
 * x402 Service Aggregator Endpoint
 *
 * Intelligent endpoint that discovers, plans, and calls multiple x402 services
 * within budget (keeping configurable profit margin). Returns synthesized answer with
 * detailed breakdown of services used, costs, and responses.
 *
 * Price is configurable via NEXT_PUBLIC_SOLVE_TASK_PRICE env var (default: $1.00)
 * Profit margin is configurable via PROFIT_MARGIN env var (default: 20%)
 *
 * @param request - The Next.js request object with { prompt: string }
 * @returns JSON response with final answer, endpoints used, costs, and profit
 */
export async function POST(request: NextRequest) {
  try {
    // Parse the request body to get the prompt
    const body = await request.json();
    const { prompt } = body;

    if (!prompt) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    console.log("\n🚀 Starting x402 Aggregator Workflow");
    console.log("📝 User Prompt:", prompt);

    // Load services from Redis cache
    const cachedData = await getCachedServices();
    if (!cachedData || !cachedData.items) {
      return NextResponse.json(
        {
          success: false,
          error: "Service cache unavailable",
          details: "Could not load x402 services from cache. Cache may need to be refreshed.",
        },
        { status: 503 },
      );
    }

    // Filter services within budget and add numeric IDs
    const fullServices = cachedData.items.filter(service => {
      return service.costValue <= BUDGET;
    });

    // Add numeric IDs to services
    const servicesWithIds = fullServices.map((service, index) => ({
      id: index,
      ...service,
    }));

    console.log(`📊 Found ${servicesWithIds.length} services within budget\n`);

    // Get AgentKit instance
    const agentKit = await getAgentKit();

    // Create x402 aggregator multi-agent workflow
    // Services and budget are set in session state via dynamic instructions
    const runner = await createX402AggregatorRunner(agentKit, servicesWithIds, BUDGET);

    console.log(
      `✅ Initialized runner with ${servicesWithIds.length} services and budget ${BUDGET}`,
    );

    // Execute the planner with only the user's task
    const startTime = Date.now();
    console.log("📝 User task:", prompt);
    const result = await runner.ask(prompt);
    const executionTime = Date.now() - startTime;

    console.log("\n✅ Workflow Complete");
    console.log(`⏱️  Execution time: ${(executionTime / 1000).toFixed(2)}s\n`);

    console.log("📦 Result:", JSON.stringify(result, null, 2));

    // Post-process: Transform service IDs to full resource details
    const aggregatorResponse = result.find(
      (r: { agent: string }) => r.agent === "aggregator_agent",
    )?.response;

    if (aggregatorResponse) {
      try {
        const parsed =
          typeof aggregatorResponse === "string"
            ? JSON.parse(aggregatorResponse)
            : aggregatorResponse;

        // Transform selectedServiceIds to endpointsUsed with full details
        if (parsed.selectedServiceIds && Array.isArray(parsed.selectedServiceIds)) {
          const endpointsUsed = parsed.selectedServiceIds
            .map((selection: { id: number }) => {
              const service = servicesWithIds.find(s => s.id === selection.id);
              if (!service) return null;

              return {
                resource: service.resource,
                description: service.description,
                cost: service.costDisplay,
                costValue: service.costValue,
                success: true,
              };
            })
            .filter(Boolean);

          // Calculate total cost
          const totalCostValue = endpointsUsed.reduce((sum, ep) => sum + (ep.costValue || 0), 0);
          const totalCost = `${totalCostValue.toFixed(2)} ${servicesWithIds[0]?.costCurrency || "USDC"}`;

          // Add to parsed response
          parsed.endpointsUsed = endpointsUsed;
          parsed.totalCost = totalCost;

          // Update the result array with enriched response
          const aggregatorIndex = result.findIndex(
            (r: { agent: string }) => r.agent === "aggregator_agent",
          );
          if (aggregatorIndex !== -1) {
            result[aggregatorIndex].response = parsed;
          }
        }
      } catch (error) {
        console.error("❌ Failed to post-process aggregator response:", error);
      }
    }

    // Extract data for formatted response
    const aggregatorDataRaw = result.find(
      (r: { agent: string }) => r.agent === "aggregator_agent",
    )?.response;

    const aggregatorData =
      typeof aggregatorDataRaw === "string" ? JSON.parse(aggregatorDataRaw) : aggregatorDataRaw;

    const finalAnswer = aggregatorData?.finalAnswer || "";
    const endpointsUsed = aggregatorData?.endpointsUsed || [];
    const totalCost = aggregatorData?.totalCost || aggregatorData?.totalEstimatedCost || 0;
    const servicesUsed = endpointsUsed.length;

    // Return the reformatted response
    return NextResponse.json({
      success: true,
      user_query: prompt,
      response: finalAnswer,
      servicesUsed,
      totalCost,
      services: endpointsUsed,
      metadata: result,
      executionTimeInSeconds: executionTime / 1000,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("\n❌ Error in x402 Aggregator:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
}
