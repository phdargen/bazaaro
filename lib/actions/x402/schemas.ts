import { z } from "zod";

// Schema for listing x402 services
export const ListX402ServicesSchema = z
  .object({
    maxUsdcPrice: z
      .number()
      .optional()
      .describe(
        "Optional maximum price in USDC whole units (e.g., 0.1 for 0.10 USDC). Only USDC payment options will be considered when this filter is applied.",
      ),
  })
  .strip()
  .describe("Parameters for listing x402 services with optional filtering");

// Schema for direct x402 payment request (with warning)
export const DirectX402RequestSchema = z
  .object({
    url: z
      .string()
      .url()
      .describe("The URL of the API endpoint (can be localhost for development)"),
    method: z
      .enum(["GET", "POST", "PUT", "DELETE", "PATCH"])
      .nullable()
      .default("GET")
      .describe("The HTTP method to use for the request"),
    headers: z
      .record(z.string())
      .optional()
      .nullable()
      .describe("Optional headers to include in the request"),
    body: z
      .any()
      .optional()
      .nullable()
      .describe("Optional request body for POST/PUT/PATCH requests"),
  })
  .strip()
  .describe("Instructions for making an HTTP request with automatic x402 payment handling.");

// Schema for selected service in budget allocation
export const SelectedServiceSchema = z.object({
  resource: z.string().describe("The URL of the x402 service endpoint"),
  description: z.string().describe("Description of what this service provides"),
  cost: z.string().describe("Cost of the service (e.g., '0.05 USDC')"),
  inputArgs: z.record(z.any()).optional().describe("Input arguments to pass to the service"),
  reason: z.string().describe("Why this service was selected for the task"),
});

// Schema for budget allocation plan
export const BudgetAllocationSchema = z.object({
  selectedServices: z
    .array(SelectedServiceSchema)
    .describe("Services selected to fulfill the task"),
  totalEstimatedCost: z.number().describe("Total estimated cost in USDC"),
  reasoning: z.string().describe("Explanation of the budget allocation strategy"),
});

// Schema for execution plan
export const ExecutionPlanSchema = z.object({
  endpoints: z
    .array(
      z.object({
        url: z.string(),
        method: z.string().default("POST"),
        body: z.record(z.any()).optional(),
        description: z.string(),
        estimatedCost: z.string(),
      }),
    )
    .describe("List of endpoints to call in parallel"),
  totalBudget: z.number().describe("Total budget allocated for this execution"),
});

// Schema for executed endpoint details in the final response
export const EndpointExecutionDetailSchema = z.object({
  resource: z.string(),
  description: z.string(),
  cost: z.string(),
  inputArgs: z.record(z.any()).optional(),
  response: z.any(),
  success: z.boolean(),
  error: z.string().optional(),
});

// Schema for aggregated response
export const AggregatedResponseSchema = z.object({
  success: z.boolean(),
  finalAnswer: z.string().describe("Synthesized answer from all endpoint responses"),
  endpointsUsed: z
    .array(EndpointExecutionDetailSchema)
    .describe("Details of successfully executed endpoints"),
  failedEndpoints: z
    .array(EndpointExecutionDetailSchema)
    .optional()
    .describe("Details of endpoints that failed"),
  totalCost: z.string().describe("Total cost incurred (e.g., '0.85 USDC')"),
  profit: z.string().describe("Profit retained (e.g., '0.15 USDC')"),
});

// Schema for fetching relevant services from cache
export const FetchRelevantServicesSchema = z.object({
  task: z.string().describe("The user's task/prompt to find relevant services for"),
  maxBudget: z.number().describe("Maximum budget in USDC for service selection"),
});

// Schema for budget allocation calculation
export const CalculateBudgetAllocationSchema = z.object({
  services: z
    .array(
      z.object({
        resource: z.string(),
        description: z.string(),
        cost: z.string(),
        input: z.record(z.any()).optional(),
      }),
    )
    .describe("Available services to choose from"),
  budget: z.number().describe("Total budget available in USDC"),
  task: z.string().describe("The user's task to optimize service selection for"),
});

// Schema for executing parallel x402 calls
export const ExecuteParallelX402CallsSchema = z.object({
  endpoints: z
    .array(
      z.object({
        url: z.string(),
        method: z.string().default("POST"),
        body: z.record(z.any()).optional(),
        description: z.string(),
        estimatedCost: z.string(),
        serviceId: z.number().optional().describe("Service ID for testing purposes"),
      }),
    )
    .describe("List of x402 endpoints to call in parallel"),
});
