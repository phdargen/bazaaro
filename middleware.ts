import { Address } from "viem";
import { paymentMiddleware, Network, Resource } from "x402-next";
import { facilitator } from "@coinbase/x402";

const facilitatorUrl = process.env.NEXT_PUBLIC_FACILITATOR_URL as Resource;
const payTo = process.env.RESOURCE_WALLET_ADDRESS as Address;
const network = process.env.NETWORK as Network;
const solveTaskPrice = process.env.NEXT_PUBLIC_SOLVE_TASK_PRICE || "1.00";
const listPrice = process.env.NEXT_PUBLIC_LIST_PRICE || "0.0001";

// The CDP API key ID and secret are required to use the mainnet facilitator
if (!payTo || !process.env.CDP_API_KEY_ID || !process.env.CDP_API_KEY_SECRET) {
  console.error("Missing required environment variables");
  process.exit(1);
}

const baseMiddleware = paymentMiddleware(
  payTo,
  {
    "/api/solveTask": {
      price: `$${solveTaskPrice}`,
      network: network,
      config: {
        discoverable: true,
        description:
          "Bazaaro is an AI-powered x402 service aggregator that smartly routes queries through appropriate x402 services and aggregates the results.",
        inputSchema: {
          bodyType: "json",
          bodyFields: {
            prompt: {
              type: "string",
              description: "The task or question you want the AI aggregator to solve using available x402 services",
              required: true,
            },
          },
        },
        outputSchema: {
          type: "object",
          properties: {
            success: {
              type: "boolean",
              description: "Whether the task was successfully completed",
            },
            user_query: {
              type: "string",
              description: "The original user prompt",
            },
            response: {
              type: "string",
              description: "The final synthesized answer from the aggregator",
            },
            servicesUsed: {
              type: "number",
              description: "Number of x402 services called",
            },
            totalCost: {
              type: "string",
              description: "Total cost of all services used (e.g., '0.50 USDC')",
            },
            services: {
              type: "array",
              description: "Detailed breakdown of each x402 service endpoint used",
              items: {
                type: "object",
                properties: {
                  resource: {
                    type: "string",
                    description: "The x402 resource URL",
                  },
                  description: {
                    type: "string",
                    description: "Service description",
                  },
                  cost: {
                    type: "string",
                    description: "Cost of this service",
                  },
                  costValue: {
                    type: "number",
                    description: "Numeric cost value",
                  },
                  success: {
                    type: "boolean",
                    description: "Whether this service call succeeded",
                  },
                },
              },
            },
            executionTimeInSeconds: {
              type: "number",
              description: "Total execution time in seconds",
            },
            timestamp: {
              type: "string",
              description: "ISO timestamp of the response",
            },
          },
          required: ["success", "user_query", "response", "servicesUsed", "totalCost", "services"],
        },
      },
    },
    "/api/list": {
      price: `$${listPrice}`,
      network: network,
      config: {
        discoverable: true,
        description: "Lists x402 services supported by Bazaaro with optional price filtering",
        inputSchema: {
          bodyType: "json",
          bodyFields: {
            maxUsdcPrice: {
              type: "number",
              description: "Optional maximum price filter in USDC (e.g., 1.0 to only show services under $1.00)",
              required: false,
            },
          },
        },
        outputSchema: {
          type: "object",
          properties: {
            success: {
              type: "boolean",
              description: "Whether the request was successful",
            },
            timestamp: {
              type: "string",
              description: "ISO timestamp of the response",
            },
            items: {
              type: "array",
              description: "List of available x402 services",
              items: {
                type: "object",
                properties: {
                  resource: {
                    type: "string",
                    description: "The x402 resource URL",
                  },
                  description: {
                    type: "string",
                    description: "Service description",
                  },
                  costDisplay: {
                    type: "string",
                    description: "Human-readable cost (e.g., '$0.10')",
                  },
                  costValue: {
                    type: "number",
                    description: "Numeric cost value in USDC",
                  },
                  costCurrency: {
                    type: "string",
                    description: "Currency (typically 'USDC')",
                  },
                },
              },
            },
            totalCount: {
              type: "number",
              description: "Total number of services returned",
            },
            cacheTimestamp: {
              type: "string",
              description: "When the service cache was last updated",
            },
          },
          required: ["success", "timestamp", "items", "totalCount"],
        },
      },
    },
  },
  process.env.NEXT_PUBLIC_FACILITATOR_URL !== "" ? { url: facilitatorUrl } : facilitator,
  {
    appName: "Bazaaro",
    appLogo: "/assets/bazaaro.png",
  },
);

/**
 * Next.js middleware for handling x402 payments
 *
 * @param request - The incoming request object
 * @returns Promise that resolves when middleware processing is complete
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function middleware(request: any) {
  return baseMiddleware(request);
}

// Configure which paths the middleware should run on
export const config = {
  matcher: ["/api/solveTask", "/api/list"],
  runtime: "nodejs",
};
