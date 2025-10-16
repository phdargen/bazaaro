import { Address } from "viem";
import { paymentMiddleware, Network, Resource } from "x402-next";

const facilitatorUrl = process.env.NEXT_PUBLIC_FACILITATOR_URL as Resource;
const payTo = process.env.RESOURCE_WALLET_ADDRESS as Address;
const network = process.env.NETWORK as Network;
const solveTaskPrice = process.env.SOLVE_TASK_PRICE || "1.00";

// The CDP API key ID and secret are required to use the mainnet facilitator
if (!payTo || !process.env.CDP_API_KEY_ID || !process.env.CDP_API_KEY_SECRET) {
  console.error("Missing required environment variables");
  process.exit(1);
}

const baseMiddleware = paymentMiddleware(
  payTo,
  {
    "/protected": {
      price: "$0.001",
      network: network,
      config: {
        description: "Access to protected content",
      },
    },
    "/api/generate": {
      price: "$0.0001",
      network: network,
      config: {
        description: "AI generation service",
      },
    },
    "/api/solveTask": {
      price: `$${solveTaskPrice}`,
      network: network,
      config: {
        description:
          "AI agent x402 service aggregator - discovers and calls multiple x402 endpoints within budget",
      },
    },
    "/api/list": {
      price: "$0.0001",
      network: network,
      config: {
        description: "x402 services discovery service",
      },
    },
  },
  // network === "base-sepolia" ? { url: facilitatorUrl } : facilitator,
  { url: facilitatorUrl },
  {
    appName: "Bazaaro",
    // appLogo: "/assets/bazaaro.png",
    // sessionTokenEndpoint: "/api/x402/session-token",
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
  // Only run payment middleware for POST requests
  if (request.method !== "POST") {
    return baseMiddleware(request);
  }

  // For non-POST requests, continue without payment middleware
  return;
}

// Configure which paths the middleware should run on
export const config = {
  matcher: ["/protected/:path*", "/api/generate", "/api/solveTask", "/api/list"],
  runtime: "nodejs",
};
