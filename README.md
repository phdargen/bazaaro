# Bazaaro - AI x402 Service Aggregator

This is a Next.js application that demonstrates advanced x402 integration with AI agents. The app includes:
- **x402 paywall protection** using `x402-next` middleware
- **AI agent task solving** using Coinbase AgentKit and ADK-TS
- **x402 service aggregator** - An intelligent multi-agent workflow that discovers, plans, and calls multiple x402 endpoints within budget

## Prerequisites

- Node.js v20+ (install via [nvm](https://github.com/nvm-sh/nvm))
- npm (comes with Node.js)
- A valid Ethereum address for receiving payments
- Coinbase CDP API credentials
- Redis instance (Upstash recommended)

## Environment Variables

Create a `.env.local` file with the following variables:

```bash
# Wallet Configuration
RESOURCE_WALLET_ADDRESS=0x...           # Your Ethereum address for receiving payments
NETWORK=base-sepolia                     # or 'base' for mainnet
NETWORK_ID=base-sepolia                  # CDP network ID

# Coinbase CDP Configuration
CDP_API_KEY_ID=...
CDP_API_KEY_SECRET=...
CDP_WALLET_SECRET=...                    # Optional: for persistent wallet
ADDRESS=0x...                            # Optional: specific wallet address
RPC_URL=...                              # Optional: custom RPC endpoint

# x402 Facilitator
NEXT_PUBLIC_FACILITATOR_URL=https://x402-facilitator.base.org

# Redis Configuration (for x402 service caching)
REDIS_URL=https://your-redis-instance.upstash.io
REDIS_TOKEN=your-redis-token

# LLM Configuration
LLM_MODEL=gemini-2.0-flash-exp          # Optional: default model for agents

# Pricing Configuration
NEXT_PUBLIC_SOLVE_TASK_PRICE=1.00       # Price for /api/solveTask endpoint
NEXT_PUBLIC_LIST_PRICE=0.0001           # Price for /api/list endpoint
PROFIT_MARGIN=0.20                      # Profit margin for solveTask (default 20%)
```

## Setup

1. Install dependencies:
```bash
npm install
```

2. Build the application:
```bash
npm run build
```

3. Start the development server:
```bash
npm run dev
```

## API Endpoints

The app includes protected routes that require payment to access:

### 1. `/api/solveTask` - AI x402 Service Aggregator (default: $1.00)

**The main feature**: An intelligent multi-agent system that aggregates multiple x402 services to solve user tasks.

**How it works:**
1. **Discovery Agent**: Searches Redis cache for relevant x402 services within budget
2. **Planning Agent**: Creates optimal budget allocation across selected services ($0.90 budget, keeping $0.10 profit)
3. **Executor Agent**: Makes parallel x402 API calls with automatic payment handling
4. **Aggregator Agent**: Synthesizes final answer with detailed cost breakdown

**Request:**
```bash
curl -X POST http://localhost:3000/api/solveTask \
  -H "Content-Type: application/json" \
  -H "X-PAYMENT: <payment-proof>" \
  -d '{"prompt": "What are the latest trends in DeFi?"}'
```

**Response:**
```json
{
  "success": true,
  "finalAnswer": "Synthesized answer from all endpoints...",
  "endpointsUsed": [
    {
      "resource": "https://api.example.com/endpoint",
      "description": "Service description",
      "cost": "0.25 USDC",
      "inputArgs": {"query": "DeFi trends"},
      "response": {"data": "..."}
    }
  ],
  "totalCost": "0.85 USDC",
  "profit": "0.15 USDC",
  "failedEndpoints": [],
  "executionTimeInSeconds": 12.5,
  "timestamp": "2025-10-16T..."
}
```

### 2. `/api/list` - x402 Service Discovery (default: $0.0001)

Lists available x402 services with optional price filtering.

**Request:**
```bash
curl "http://localhost:3000/api/list?maxUsdcPrice=0.1" \
  -H "X-PAYMENT: <payment-proof>"
```

## x402 Service Cache Management

The application uses Redis to cache x402 service discovery results for performance.

### Manual Cache Refresh

Run the cache refresh script manually:

```bash
npx tsx scripts/refresh-x402-cache.ts
```

### Automated Daily Refresh

A GitHub Action workflow automatically refreshes the cache daily at 00:00 UTC. Configure these secrets in your repository:

- `CDP_API_KEY_ID`
- `CDP_API_KEY_SECRET`
- `CDP_WALLET_SECRET`
- `NETWORK_ID`
- `REDIS_URL`
- `REDIS_TOKEN`

The workflow is located at `.github/workflows/refresh-x402-cache.yml`.

## Architecture

### Multi-Agent Workflow

The x402 aggregator uses ADK-TS sequential agent workflow:

```
User Prompt
    ↓
[Discovery Agent] → Finds relevant services in Redis cache
    ↓
[Planning Agent] → Creates budget allocation plan
    ↓
[Executor Agent] → Makes parallel x402 calls
    ↓
[Aggregator Agent] → Synthesizes final answer
    ↓
Final Response
```

### Key Components

- **`lib/redis/`** - Redis client and x402 cache management
- **`lib/tools/`** - Custom ADK tools for service discovery and execution
- **`lib/agents/`** - Multi-agent workflow configuration
- **`lib/actions/x402/`** - x402 action providers and utilities
- **`scripts/`** - Maintenance scripts (cache refresh)

## Middleware Configuration

The x402 middleware protects the API endpoints by requiring payment before access:

```typescript
// middleware.ts
import { paymentMiddleware, Network, Resource } from "x402-next";

const payTo = process.env.RESOURCE_WALLET_ADDRESS as Address;
const solveTaskPrice = process.env.NEXT_PUBLIC_SOLVE_TASK_PRICE || "1.00";
const listPrice = process.env.NEXT_PUBLIC_LIST_PRICE || "0.0001";

export const middleware = paymentMiddleware(
  payTo,
  {
    "/api/solveTask": {
      price: `$${solveTaskPrice}`,
      network: "base",
      config: {
        description: "AI agent x402 service aggregator",
      },
    },
    "/api/list": {
      price: `$${listPrice}`,
      network: "base",
      config: {
        description: "x402 services discovery service",
      },
    },
  },
  { url: facilitatorUrl }
);

// Configure which paths the middleware should run on
export const config = {
  matcher: ["/api/solveTask", "/api/list"],
  runtime: "nodejs",
};
```

## Response Format

### Payment Required (402)
```json
{
  "error": "X-PAYMENT header is required",
  "paymentRequirements": {
    "scheme": "exact",
    "network": "base",
    "maxAmountRequired": "1000000",
    "resource": "http://localhost:3000/api/solveTask",
    "description": "AI agent x402 service aggregator",
    "mimeType": "",
    "payTo": "0xYourAddress",
    "maxTimeoutSeconds": 60,
    "asset": "0x...",
    "outputSchema": null,
    "extra": null
  }
}
```

### Successful Response
```ts
// Headers
{
  "X-PAYMENT-RESPONSE": "..." // Encoded response object
}
```

## Extending the Example

To add more protected routes, update the middleware configuration:

```typescript
const solveTaskPrice = process.env.NEXT_PUBLIC_SOLVE_TASK_PRICE || "1.00";
const listPrice = process.env.NEXT_PUBLIC_LIST_PRICE || "0.0001";

export const middleware = paymentMiddleware(
  payTo,
  {
    "/api/solveTask": {
      price: `$${solveTaskPrice}`,
      network: "base",
      config: {
        description: "AI agent x402 service aggregator",
      },
    },
    "/api/list": {
      price: `$${listPrice}`,
      network: "base",
      config: {
        description: "x402 services discovery service",
      },
    },
    "/api/premium": {
      price: "$0.01", // Or use an env var: process.env.NEXT_PUBLIC_PREMIUM_PRICE
      network: "base",
      config: {
        description: "Premium API access",
      },
    },
  }
);

export const config = {
  matcher: ["/api/solveTask", "/api/list", "/api/premium"],
  runtime: "nodejs",
};
```