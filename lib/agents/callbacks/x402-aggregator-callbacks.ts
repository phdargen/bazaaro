import { CallbackContext, Content } from "@iqai/adk";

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

/**
 * Callback for planner agent that enriches selected service IDs with full service data
 *
 * @param servicesWithIds - Full service data with IDs for enrichment
 * @returns Async callback function for planner agent
 */
export function createPlannerAfterAgentCallback(servicesWithIds: ServiceWithId[]) {
  return async (callbackContext: CallbackContext): Promise<Content | undefined> => {
    console.log("🔄 Planner afterAgentCallback triggered");

    // Get the agent's output from session history (last model content)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const session = (callbackContext as any)._invocationContext?.session;
    const events = session?.events ?? [];
    const agentName = callbackContext.agentName;

    console.log(`📊 Total events: ${events.length}, Agent: ${agentName}`);

    // Find events authored by this agent with text content
    const agentEvents = events.filter(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (e: any) => e.author === agentName && e.content?.parts?.[0]?.text,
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
        const selectedServicesWithSchemas = parsed.selectedServiceIds
          .map((selection: { id: number }) => {
            const fullService = servicesWithIds.find(s => s.id === selection.id);
            if (!fullService) {
              console.warn(`⚠️  Service with ID ${selection.id} not found`);
              return null;
            }

            console.log(`✅ Selected service ${fullService.id}: ${fullService.resource}`);
            console.log(`   Method: ${fullService.input?.method || "GET"}`);
            console.log(`   Body fields: ${JSON.stringify(fullService.input?.bodyFields || {})}`);
            console.log(`   Query params: ${JSON.stringify(fullService.input?.queryParams || {})}`);

            // Return full service info with schemas - executor will decide field values
            return {
              id: fullService.id,
              resource: fullService.resource,
              description: fullService.description,
              costValue: fullService.costValue,
              costDisplay: fullService.costDisplay,
              input: fullService.input, // Pass full input schema to executor
            };
          })
          .filter(s => s !== null);

        // Save to state with the original task
        callbackContext.state.set("selected_services", selectedServicesWithSchemas);
        callbackContext.state.set("user_task", taskText);
        console.log(
          `💾 Saved ${selectedServicesWithSchemas.length} services with schemas for executor`,
        );
      }
    } catch (error) {
      console.error("❌ Failed to enrich planner response:", error);
    }

    return undefined;
  };
}
