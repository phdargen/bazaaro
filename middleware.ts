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
        description:
          "AI agent x402 service aggregator - discovers and calls multiple x402 endpoints within budget",
      },
    },
    "/api/list": {
      price: `$${listPrice}`,
      network: network,
      config: {
        description: "x402 services discovery service",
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
