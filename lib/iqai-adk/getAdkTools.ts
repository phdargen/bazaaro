/**
 * Main exports for the CDP ADK-TS package
 */

import { type BaseTool, convertMcpToolToBaseTool } from "@iqai/adk";
import { AgentKit } from "@coinbase/agentkit";
import { getMcpTools } from "@coinbase/agentkit-model-context-protocol";

export type AdkTool = BaseTool;

/**
 * Get ADK-TS tools from an AgentKit instance
 *
 * @param agentKit - The AgentKit instance
 * @returns An array of ADK BaseTool instances
 */
export async function getAdkTools(agentKit: AgentKit): Promise<BaseTool[]> {
  const { tools, toolHandler } = await getMcpTools(agentKit);
  
  // Wrap toolHandler with debug logging
  const debugToolHandler = async (name: string, args: unknown) => {
    console.log(`🔧 Invoking action: ${name} with args:`, args);
    
    try {
      const result = await toolHandler(name, args);
      console.log(`✅ Result:`, result);
      return result;
    } catch (error) {
      console.error(`❌ Error invoking ${name}:`, error);
      throw error;
    }
  };
  
  const baseTools = await Promise.all(
    tools.map(async mcpTool => convertMcpToolToBaseTool({ mcpTool, toolHandler: debugToolHandler })),
  );
  return baseTools;
}
