import { NextRequest, NextResponse } from "next/server";
import {
  AgentKit,
  walletActionProvider,
  CdpEvmWalletProvider,
  pythActionProvider,
  x402ActionProvider,
} from "@coinbase/agentkit";
import { AgentBuilder } from "@iqai/adk";
import { getAdkTools } from "@/lib/iqai-adk";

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

  console.log("address", walletProvider.getAddress());

  // Initialize AgentKit with action providers
  const agentkit = await AgentKit.from({
    walletProvider,
    actionProviders: [pythActionProvider(), x402ActionProvider(), walletActionProvider()],
  });

  return agentkit;
}

/**
 * Protected API endpoint that requires x402 payment to access.
 * Uses AgentKit with iqai-adk to solve tasks via an AI agent.
 *
 * @param request - The Next.js request object
 * @returns JSON response with agent output and execution details
 */
export async function POST(request: NextRequest) {
  try {
    // Parse the request body to get the prompt
    const body = await request.json();
    const { prompt } = body;

    if (!prompt) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    // Get AgentKit instance
    const agentKit = await getAgentKit();

    // Convert AgentKit actions to iqai-adk tools
    const tools = await getAdkTools(agentKit);

    // Get model from environment or use default
    const model = process.env.LLM_MODEL || "gemini-2.0-flash-exp";

    // Create agent using AgentBuilder
    const { runner } = await AgentBuilder.create("bazaaro")
      .withModel(model)
      .withDescription(
        "AI agent that can interact onchain using the Coinbase Developer Platform AgentKit",
      )
      .withInstruction(
        `
        You are a helpful agent that can interact onchain using the Coinbase Developer Platform AgentKit. 
        You are empowered to interact onchain using your tools. If you ever need funds, you can request them 
        from the faucet if you are on network ID 'base-sepolia'. If there is a 5XX (internal) HTTP error code, 
        ask the user to try again later. If someone asks you to do something you can't do with your currently 
        available tools, you must say so, and encourage them to implement it themselves using the CDP SDK + 
        Agentkit, recommend they go to docs.cdp.coinbase.com for more information. Be concise and helpful with 
        your responses. Execute the user's request using the available tools.
      `,
      )
      .withTools(...tools)
      .withAfterToolCallback(async (context, result) => {
        console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
        console.log(`✅ Tool Execution Complete: ${context.name}`);
        console.log(`   Result Type: ${typeof result}`);
        console.log(`   Result Value:`, result);
        console.log(`   Result JSON:`, JSON.stringify(result, null, 2));
        console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
      })
      .build();

    // Execute the agent with the user's prompt
    const startTime = Date.now();
    const result = await runner.ask(prompt);
    const executionTime = Date.now() - startTime;

    // Extract execution details
    const executionDetails = {
      executionTimeInSeconds: executionTime / 1000,
      model,
      toolsAvailable: tools.length,
    };

    // Return success response with both final answer and execution details
    return NextResponse.json({
      success: true,
      prompt,
      response: result,
      executionDetails,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error in solveTask API:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
