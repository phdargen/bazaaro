import { z } from "zod";

/**
 * Schema for planner agent input
 */
export const PlannerInputSchema = z.object({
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

/**
 * Schema for planner agent output
 */
export const PlannerOutputSchema = z.object({
  selectedServiceIds: z.array(
    z.object({
      id: z.number(),
    }),
  ),
  totalEstimatedCost: z.number(),
});

// Export types
export type PlannerInput = z.infer<typeof PlannerInputSchema>;
export type PlannerOutput = z.infer<typeof PlannerOutputSchema>;
