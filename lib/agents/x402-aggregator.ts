/**
 * Multi-agent sequential workflow for x402 service aggregation
 *
 * Workflow: Planning → Execution → Aggregation
 */

import { AgentBuilder, LlmAgent } from "@iqai/adk";
import { AgentKit } from "@coinbase/agentkit";
import { getAdkTools } from "../iqai-adk";
import { AggregatedResponseSchema } from "../actions/x402/schemas";
import { PlannerOutputSchema } from "./schemas/x402-aggregator-schemas";
import { createPlannerAfterAgentCallback } from "./callbacks/x402-aggregator-callbacks";
import dotenv from "dotenv";
dotenv.config();

/**
 * Service object with ID for agent processing
 */
interface ServiceWithId {
  id: number;
  resource: string;
  description: string;
  costValue: number;
  costCurrency: string;
  costDisplay: string;
  input?: Record<string, unknown>;
  network: string;
}

// Calculate budget based on profit margin (default 20%)
const ENDPOINT_PRICE = parseFloat(process.env.NEXT_PUBLIC_SOLVE_TASK_PRICE || "1.00");
const PROFIT_MARGIN = parseFloat(process.env.PROFIT_MARGIN || "0.20");
const BUDGET = ENDPOINT_PRICE * (1 - PROFIT_MARGIN);

/**
 * Creates and configures the x402 aggregator multi-agent workflow
 *
 * @param agentKit - AgentKit instance with wallet provider
 * @param servicesWithIds - Full service data with IDs for enrichment
 * @param budget - Budget for service selection
 * @returns Built agent runner ready for execution
 */
export async function createX402AggregatorRunner(
  agentKit: AgentKit,
  servicesWithIds: ServiceWithId[],
  budget: number = BUDGET,
) {
  const model = process.env.LLM_MODEL || "gemini-2.0-flash-exp";
  const model_executor = process.env.LLM_MODEL_EXECUTOR || "gemini-2.0-flash-exp";

  // Get all tools converted from AgentKit actions
  const allTools = await getAdkTools(agentKit);

  console.log(`🔧 Total tools available: ${allTools.length}`);
  console.log(`🔧 Tool names: ${allTools.map(t => t.name).join(", ")}`);

  // Filter tools for executor agent
  const executorTool = allTools.filter(
    tool => tool.name === "CustomActionProvider_execute_parallel_x402_calls",
  );

  console.log(`🔧 Executor tool found: ${executorTool.length > 0 ? "YES" : "NO"}`);
  if (executorTool.length === 0) {
    console.error("❌ CRITICAL: execute_parallel_x402_calls tool not found!");
    console.error(
      "Available tools:",
      allTools.map(t => t.name),
    );
  }

  // Agent 1: Planner - Selects relevant services by ID only
  const plannerAgent = new LlmAgent({
    name: "planner_agent",
    description: "Selects relevant x402 services by ID based on task requirements",
    model,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    outputSchema: PlannerOutputSchema as any,
    outputKey: "planner_output",
    generateContentConfig: {
      responseMimeType: "application/json",
    },
    instruction: _ => {
      console.log(`🔍 Planner instruction - Services available: ${servicesWithIds.length}`);

      const minimalServices = servicesWithIds.map(s => ({
        id: s.id,
        description: s.description,
        costValue: s.costValue,
      }));

      return `Your job is to analyze the user's task/query and select the most relevant service IDs.

AVAILABLE SERVICES:
${JSON.stringify(minimalServices, null, 2)}

BUDGET: $${budget} USDC

TASK:
1. Review the user's task
2. Select at least 1 service (better more) from the list above that is relevant to accomplishing the task
3. Strictly stay within the budget
4. Return ONLY the IDs of selected services

OUTPUT FORMAT (JSON only):
{
  "selectedServiceIds": [
    {
      "id": 1
    },
    {
      "id": 3
    }
  ],
  "totalEstimatedCost": X.XX 
}

IMPORTANT:
- Only return service IDs that exist in the services list above
- totalEstimatedCost = sum of costValue for all selected services
- Prioritize relevance over cost
`;
    },
    afterAgentCallback: createPlannerAfterAgentCallback(servicesWithIds),
  });

  // Agent 2: Executor - Makes parallel x402 calls
  const executorAgent = new LlmAgent({
    name: "executor_agent",
    description:
      "Intelligently constructs API requests and executes x402 API calls in parallel with automatic payment handling",
    model: model_executor,
    tools: executorTool,
    disallowTransferToParent: true,
    disallowTransferToPeers: true,
    outputKey: "execution_results",
    instruction: ctx => {
      const selectedServices = ctx.state.selected_services || [];
      const userTask = ctx.state.user_task || "";

      console.log(`🔍 Executor instruction - Services to call: ${selectedServices.length}`);
      console.log(`🔍 Executor instruction - User task: ${userTask}`);

      // Build detailed service info for the agent
      const serviceDetails = selectedServices
        .map((service, idx: number) => {
          const method = service.input?.method || "GET";
          const bodyFields = service.input?.bodyFields || {};
          const queryParams = service.input?.queryParams || {};

          let fieldsInfo = "";
          if (Object.keys(bodyFields).length > 0) {
            fieldsInfo =
              "Body Fields:\n" +
              Object.entries(bodyFields)
                .map(([fieldName, fieldDef]: [string, unknown]) => {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const fieldDefAny = fieldDef as any;
                  const required = fieldDefAny.required ? " (REQUIRED)" : " (optional)";
                  const desc = fieldDefAny.description || "No description";
                  const type = fieldDefAny.type || "any";
                  return `      - ${fieldName}${required}: ${desc} [type: ${type}]`;
                })
                .join("\n");
          }

          if (Object.keys(queryParams).length > 0) {
            fieldsInfo +=
              "\n   Query Parameters:\n" +
              Object.entries(queryParams)
                .map(([paramName, paramDesc]) => {
                  return `      - ${paramName}: ${paramDesc}`;
                })
                .join("\n");
          }

          return `${idx + 1}. Service ID ${service.id}
   URL: ${service.resource}
   Method: ${method}
   Description: ${service.description}
   Cost: ${service.costDisplay}
   ${fieldsInfo || "   No input parameters required"}`;
        })
        .join("\n\n");

      return `You are an intelligent execution agent. Your task is to construct proper API requests, execute them with the execute_parallel_x402_calls tool and format the results.

USER'S ORIGINAL TASK:
"${userTask}"

SERVICES TO CALL:
${serviceDetails}

YOUR TASK:
1. For each service above, analyze its input fields and construct appropriate values based on the user's task
2. Think carefully about what each field needs:
   - For Twitter handle fields: extract or infer Twitter handles (e.g., "@elonmusk")
   - For limit/count fields: use reasonable numbers (e.g., 10, 20)
   - For cursor/pagination fields: use null or undefined (first page)
   - For query/prompt fields: use the user's task or relevant parts of it
   - For code fields: write appropriate code to accomplish the task
   - For date fields: use appropriate date formats
   - For boolean fields: use true/false based on context
3. Construct an endpoints array where each endpoint has:
   {
     "url": "service.resource",
     "method": "service.input.method",
     "body": { properly populated fields },
     "queryParams": { properly populated params },
     "description": "service.description",
     "estimatedCost": "service.costDisplay",
     "serviceId": service.id
   }
4. Call execute_parallel_x402_calls with your constructed endpoints array
5. After receiving the responses, format your final response as a JSON object with service responses organized by ID:
   {
     "serviceId_1": {
       "data": <response data>,
       "status": "success" or "error"
     },
     "serviceId_2": {
       "data": <response data>,
       "status": "success" or "error"
     }
   }

RESPONSE FORMATTING RULES:
- For SHORT responses (< 500 characters): Copy the response data EXACTLY as retrieved
- For LONG responses (>= 500 characters) with extensive metadata: Condense into a comprehensive summary that captures key information
- Always include the service ID as the key
- Include status field to indicate success or error
- If a service call fails, include error message in the data field

IMPORTANT:
- READ each field's description and type carefully
- THINK about what value makes sense for that specific field
- If options are provided, you MUST strictly follow the options provided
- Required fields MUST have appropriate values
- When you constructed the API requests, call the execute_parallel_x402_calls tool with the endpoints array

ABSOLUTELY CRITICAL:
- You always have to follow all these steps in order and without skipping any:  
   - Construct the API requests
   - Call the execute_parallel_x402_calls tool with the endpoints array
   - Format the results as specified above
- You must not ask for permission or clarification, just execute the task to the best of your ability
`;
    },
  });

  // Agent 3: Aggregator - Synthesizes final answer with cost breakdown
  const aggregatorAgent = new LlmAgent({
    name: "aggregator_agent",
    description: "Synthesizes final answer from all endpoint responses with cost breakdown",
    model,
    disallowTransferToParent: true,
    disallowTransferToPeers: true,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    outputSchema: AggregatedResponseSchema as any,
    generateContentConfig: {
      responseMimeType: "application/json",
    },
    includeContents: "default",
    instruction: ctx => {
      const userTask = ctx.state.user_task || "";
      const executionResults = ctx.state.execution_results || "";
      const plannerOutput = ctx.state.planner_output || {};

      return `You are a response aggregation agent. Your task is to:

1. Review all execution results 
2. Strictly based on the execution results, synthesize a final answer to the user's original task "${userTask}"
3. Combine information from all successful endpoint responses below:

EXECUTION RESULTS:
${executionResults}

PLANNER OUTPUT:
${JSON.stringify(plannerOutput, null, 2)}

OUTPUT FORMAT:
You MUST respond with ONLY valid JSON matching this exact structure:
{
  "success": true,
  "finalAnswer": "your synthesized answer here",
  "selectedServiceIds": ${JSON.stringify(plannerOutput.selectedServiceIds || [])},
  "totalEstimatedCost": ${plannerOutput.totalEstimatedCost || 0}
}

RESPONSE FORMATTING GUIDELINES for finalAnswer:

STRUCTURE REQUIREMENTS:
1. Lead with 1-2 sentence direct answer to the user's question
2. Add a blank line after the intro
3. Organize into topic sections with ## Headers
4. Each section should have:
   - A clear ## Markdown header (e.g., "## Key Market Trends")
   - Blank line after header
   - 2-4 short paragraphs (2-3 sentences each)
   - Blank line between paragraphs
   - Blank line before next section header

FORMATTING RULES:
- ALWAYS use ## for section headers (not plain text, not #, not ###)
- ALWAYS add blank lines between sections
- ALWAYS add blank lines between paragraphs
- Use **bold** for key numbers or names (sparingly)
- Only use bullet points for actual lists (3+ related items)
- Keep paragraphs short - max 3 sentences

CONTENT RULES:
- Start with the most important/relevant information first
- Consolidate similar information - don't repeat
- Remove low-value details and metadata
- Use plain conversational language
- End with a brief takeaway sentence

EXAMPLE STRUCTURE:
[1-2 sentence direct answer]

## [First Topic]

[Short paragraph about this topic]

[Another short paragraph if needed]

## [Second Topic]

[Short paragraph]

## [Third Topic if needed]

[Short paragraph]

## [Takeaway]

[Brief takeaway sentence]

IMPORTANT:
- Copy selectedServiceIds and totalEstimatedCost EXACTLY from the planner output above
- Focus on answering the user's specific question, not showing all available data
- Proper spacing and headers are CRITICAL for readability
`;
    },
  });
  // Build sequential workflow: Planner → Executor → Aggregator
  const { runner } = await AgentBuilder.create("x402_aggregator")
    .withDescription(
      "Intelligent x402 service aggregator that plans executes, and synthesizes results from multiple paid API endpoints",
    )
    .asSequential([plannerAgent, executorAgent, aggregatorAgent])
    .build();

  return runner;
}
