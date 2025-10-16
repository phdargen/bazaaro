/**
 * Multi-agent sequential workflow for x402 service aggregation
 *
 * Workflow: Planning → Execution → Aggregation
 */

import { AgentBuilder, CallbackContext, Content, LlmAgent, PlanReActPlanner } from "@iqai/adk";
import { AgentKit } from "@coinbase/agentkit";
import { getAdkTools } from "../iqai-adk";
import { z } from "zod";
import { AggregatedResponseSchema } from "../actions/x402/schemas";

const BUDGET = 0.9; // $0.90 budget (keeping 10% profit from $1.00 endpoint price)

// Agent input/output schemas
const PlannerInputSchema = z.object({
  task: z.string(),
  budget: z.number(),
  services: z.array(
    z.object({
      id: z.number(),
      description: z.string(),
      costValue: z.number(),
    }),
  ),
});

const PlannerOutputSchema = z.object({
  selectedServiceIds: z.array(
    z.object({
      id: z.number(),
    }),
  ),
  totalEstimatedCost: z.number(),
});

const ExecutorInputSchema = z.object({
  endpoints: z.array(
    z.object({
      url: z.string(),
      method: z.string(),
      body: z.record(z.any()).optional(),
      queryParams: z.record(z.any()).optional(),
      description: z.string(),
      estimatedCost: z.string(),
    }),
  ),
});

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
  servicesWithIds: Array<{ id: number; [key: string]: any }>,
  budget: number = BUDGET,
) {
  const model = process.env.LLM_MODEL || "gemini-2.0-flash-exp";

  // Get all tools converted from AgentKit actions
  const allTools = await getAdkTools(agentKit);
  console.log(`📦 Total tools available: ${allTools.length}`);
  console.log(`📝 Tool names: ${allTools.map(t => t.name).join(', ')}`);

  // Filter tools for executor agent
  const executorTool = allTools.filter(tool => tool.name === "CustomActionProvider_execute_parallel_x402_calls");
  console.log(`🔧 Executor tools filtered: ${executorTool.length}`);

  // Agent 1: Planner - Selects relevant services by ID only
  const plannerAgent = new LlmAgent({
    name: "planner_agent",
    description: "Selects relevant x402 services by ID based on task requirements",
    model,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    outputSchema: PlannerOutputSchema as any,
    outputKey: "planner_output",
    //disallowTransferToParent: true,
    //disallowTransferToPeers: true,
    generateContentConfig: { 
      //temperature: 0.1,
      responseMimeType: "application/json",
    },
    instruction: (ctx) => {
      console.log(`🔍 Planner instruction - Services available: ${servicesWithIds.length}`);
      
      const minimalServices = servicesWithIds.map((s: any) => ({
        id: s.id,
        description: s.description,
        costValue: s.costValue,
      }));
      
      return `You are a service selection agent. Your job is to analyze the task and select relevant service IDs.

AVAILABLE SERVICES:
${JSON.stringify(minimalServices, null, 2)}

BUDGET: $${budget} USDC

TASK:
1. Review the user's task
2. Select services from the list above that are relevant to accomplishing the task
3. Stay within the budget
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
  "totalEstimatedCost": 0.25
}

IMPORTANT:
- Only return service IDs that exist in the services list above
- totalEstimatedCost = sum of costValue for all selected services
- Select services that best help accomplish the user's task
- Prioritize relevance over cost, but stay within budget`;
    },
    afterAgentCallback: async (callbackContext: CallbackContext): Promise<Content | undefined> => {
      console.log("🔄 Planner afterAgentCallback triggered");

      // Get the agent's output from session history (last model content)
      const session = (callbackContext as any)._invocationContext?.session;
      const events = session?.events ?? [];
      const agentName = (callbackContext as any)._invocationContext?.agent?.name;
      
      console.log(`📊 Total events: ${events.length}, Agent: ${agentName}`);
      
      // Find events authored by this agent with text content
      const agentEvents = events.filter((e: any) => 
        e.author === agentName && 
        e.content?.parts?.[0]?.text
      );
      
      console.log(`📋 Agent events found: ${agentEvents.length}`);
      
      if (agentEvents.length === 0) {
        console.log(`❌ No events found for agent: ${agentName}`);
        return undefined;
      }

      const lastAgentEvent = agentEvents[agentEvents.length - 1];
      const lastPart = lastAgentEvent.content?.parts?.[0];
      
      if (!lastPart?.text) {
        console.log("❌ No text in last agent event");
        return undefined;
      }
      
      console.log(`📄 Original output: ${lastPart.text.substring(0, 200)}...`);

      // Extract task from original user input
      let taskText = "";
      const userParts = callbackContext.userContent?.parts ?? [];
      if (userParts.length > 0 && userParts[0].text) {
        try {
          const userInput = JSON.parse(userParts[0].text);
          taskText = userInput.task || "";
        } catch {
          taskText = userParts[0].text;
        }
      }

      try {
        const parsed = JSON.parse(lastPart.text);
        
        // Enrich selectedServiceIds with full service data
        if (parsed.selectedServiceIds && Array.isArray(parsed.selectedServiceIds)) {
          const enrichedServices = parsed.selectedServiceIds.map((selection: { id: number }) => {
            const fullService = servicesWithIds.find(s => s.id === selection.id);
            if (!fullService) {
              console.warn(`⚠️  Service with ID ${selection.id} not found`);
              return selection;
            }
            
            // Construct body based on service input schema
            const body: Record<string, any> = {};
            if (fullService.input?.bodyFields) {
              for (const [fieldName] of Object.entries(fullService.input.bodyFields)) {
                body[fieldName] = taskText;
              }
            }
            
            return {
              id: fullService.id,
              resource: fullService.resource,
              description: fullService.description,
              costValue: fullService.costValue,
              costDisplay: fullService.costDisplay,
              method: fullService.input?.method || "GET",
              body,
              queryParams: {},
            };
          });
          
          console.log(`✅ Enriched ${enrichedServices.length} services`);
          
          // Save enriched services to session state for next agent
          callbackContext.state.set('enriched_services', enrichedServices);
          console.log(`💾 Saved ${enrichedServices.length} enriched services to state`);
          
          // Also prepare endpoints for executor agent
          const endpoints = enrichedServices.map((service: any) => ({
            url: service.resource,
            method: service.method || "GET",
            body: service.body || {},
            queryParams: service.queryParams || {},
            description: service.description,
            estimatedCost: service.costDisplay,
            serviceId: service.id,
          }));
          callbackContext.state.set('endpoints_to_execute', endpoints);
          console.log(`💾 Prepared ${endpoints.length} endpoints for execution`);
        } 
      } catch (error) {
        console.error("❌ Failed to enrich planner response:", error);
      }
      
      return undefined;
    },
  });

  // Agent 2: Executor - Makes parallel x402 calls
  const executorAgent = new LlmAgent({
    name: "executor_agent",
    description: "Executes x402 API calls in parallel with automatic payment handling",
    model,
    tools: executorTool,
    disallowTransferToParent: true,
    disallowTransferToPeers: true,
    outputKey: "execution_results",
    instruction: (ctx) => {
      const endpoints = ctx.state.endpoints_to_execute || [];
      console.log(`🔍 Executor instruction - Endpoints to execute: ${endpoints.length}`);
      console.log(`🔍 Executor instruction - Endpoints: ${JSON.stringify(endpoints, null, 2)}`);
      return `You are an execution agent. You MUST call the execute_parallel_x402_calls tool with the endpoints below.

ENDPOINTS TO EXECUTE:
${JSON.stringify(endpoints, null, 2)}

Your task:
1. Call the execute_parallel_x402_calls tool with ALL the endpoints listed above
2. Pass the complete endpoints array to the tool
3. Return the execution results

You MUST use the execute_parallel_x402_calls tool now with these ${endpoints.length} endpoints.`;
    },
  });

  // Agent 3: Aggregator - Synthesizes final answer with cost breakdown
  const aggregatorAgent = new LlmAgent({
    name: "aggregator_agent",
    description: "Synthesizes final answer from all endpoint responses with cost breakdown",
    model,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    outputSchema: AggregatedResponseSchema as any,
    generateContentConfig: { 
      temperature: 0.5,
      responseMimeType: "application/json",
    },
    includeContents: "default",
    instruction: `You are a response aggregation agent. Your task is to:

1. Review all execution results (successful and failed)
2. Synthesize a comprehensive final answer to the user's original task
3. Combine information from all successful endpoint responses
4. Note any failed endpoints and what information may be missing
5. Calculate total cost and profit (budget was $${BUDGET} USDC, so profit = 0.90 - totalCost)

OUTPUT FORMAT:
You MUST respond with ONLY valid JSON matching this exact structure:
{
  "success": true,
  "finalAnswer": "comprehensive answer combining all endpoint data",
  "endpointsUsed": [
    {
      "resource": "endpoint_url",
      "costDisplay": "0.05 USDC",
      "response": "response data or summary"
    }
  ],
  "failedEndpoints": [],
  "totalCost": "0.XX USDC",
  "profit": "0.XX USDC"
}

Be thorough and informative in the finalAnswer, citing which services provided which information.`,
  });

  // Build sequential workflow: Planner → Executor → Aggregator
  const { runner } = await AgentBuilder.create("x402_aggregator")
    .withDescription(
      "Intelligent x402 service aggregator that plans, executes, and synthesizes results from multiple paid API endpoints",
    )
    .asSequential([plannerAgent, executorAgent])
    .build();

  return runner;
}

// Export schemas and types for use by workflow callers
export { PlannerInputSchema, PlannerOutputSchema };
export type PlannerInput = z.infer<typeof PlannerInputSchema>;
export type PlannerOutput = z.infer<typeof PlannerOutputSchema>;
