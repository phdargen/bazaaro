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
