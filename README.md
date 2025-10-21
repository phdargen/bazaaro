# Bazaaro - AI x402 Service Aggregator

**Bazaaro** is an intelligent AI-powered marketplace aggregator that automatically discovers, selects, and orchestrates multiple x402 paid API services to answer user queries. Think of it as a smart shopping assistant for the x402 protocol - users pay once, and Bazaaro intelligently routes their query through multiple relevant paid endpoints, aggregating all responses into a comprehensive answer while managing budgets and maximizing value.

This Next.js application demonstrates advanced x402 integration with AI agents. The app includes:
- **x402 paywall protection** using `x402-next` middleware
- **AI agent task solving** using Coinbase AgentKit and IQ AI's ADK-TS framework
- **x402 service aggregator** - An intelligent multi-agent workflow that selects, calls, and synthesizes responses from multiple x402 endpoints within budget

## Why IQ AI's ADK-TS?

Bazaaro leverages **[IQ AI's Agent Development Kit for TypeScript (ADK-TS)](https://adk.iqai.com/docs/framework/get-started)** as the orchestration framework for its multi-agent workflow. ADK-TS was chosen for several key reasons:

- **Sequential Agent Workflows**: ADK-TS provides first-class support for sequential multi-agent orchestration, allowing us to chain Planner → Executor → Aggregator agents with shared state management
- **Type-Safe Agent Development**: Full TypeScript support ensures type safety across agent interactions, tool integrations, and state management
- **Flexible Tool Integration**: Seamless integration with Coinbase AgentKit actions through ADK's tool abstraction, enabling x402 payment operations
- **Production-Ready**: Built-in session management, structured outputs with Zod schemas, and comprehensive callback systems for workflow observability
- **Developer Experience**: Intuitive `AgentBuilder` API and powerful agent configuration options (custom instructions, output schemas, inter-agent communication controls)

The framework's modular architecture allowed us to build a sophisticated three-agent system that handles service discovery, intelligent planning, parallel API execution, and response synthesis - all with clean, maintainable TypeScript code.

## Prerequisites

- Node.js v22+ (install via [nvm](https://github.com/nvm-sh/nvm))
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
GOOGLE_API_KEY= # if using gemini
OPENAI_API_KEY= # if using gpt

# Pricing Configuration
NEXT_PUBLIC_SOLVE_TASK_PRICE=1.00       # Price for /api/solveTask endpoint (default: $1.00)
NEXT_PUBLIC_LIST_PRICE=0.001           # Price for /api/list endpoint (default: $0.001)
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

**The main feature**: An intelligent three-agent system that aggregates multiple x402 services to solve user tasks.

**Multi-Agent Workflow (Planner → Executor → Aggregator):**

1. **Planner Agent**: Analyzes the user's query and selects the most relevant x402 services from the cached catalog based on service descriptions and budget constraints ($0.80 available, keeping $0.20 profit with 20% margin)

2. **Executor Agent**: Intelligently constructs API requests for each selected service (inferring required parameters from service schemas) and makes parallel x402 API calls with automatic payment handling via AgentKit

3. **Aggregator Agent**: Synthesizes responses from all successful API calls into a comprehensive, well-formatted answer with detailed cost breakdown

**Pre-Workflow Service Discovery:**
Before the multi-agent workflow runs, services are pre-loaded from Redis cache. The cache is populated by a separate discovery process that:
- Discovers x402 services from the primary x402 network facilitator
- Fetches additional services from the PayAI facilitator
- Automatically filters out test/development endpoints (questflow, staging.toolkit.dev, bazaaro)
- Deduplicates entries, keeping only the most recently updated service records
- Stores everything in Redis for fast runtime access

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

A GitHub Action workflow automatically refreshes the cache daily at 00:00 UTC. 

The workflow is located at `.github/workflows/refresh-x402-cache.yml`.

## Architecture

### Multi-Agent Workflow

The x402 aggregator uses ADK-TS sequential agent workflow with three specialized agents:

```
User Prompt
    ↓
Pre-loaded Services (from Redis cache)
    ↓
[Planner Agent] → Selects relevant services within budget
    ↓
[Executor Agent] → Constructs requests & makes parallel x402 calls
    ↓
[Aggregator Agent] → Synthesizes final answer with cost breakdown
    ↓
Final Response
```

### Key Components

- **`lib/redis/`** - Redis client and x402 cache management
- **`lib/tools/`** - Custom ADK tools for service discovery and execution
- **`lib/agents/`** - Multi-agent workflow configuration
- **`lib/actions/x402/`** - x402 action providers and utilities
- **`scripts/`** - Maintenance scripts (cache refresh)