import { z } from "zod";
import {
  customActionProvider,
  EvmWalletProvider,
  SvmWalletProvider,
  type WalletProvider,
} from "@coinbase/agentkit";
import {
  ListX402ServicesSchema,
  DirectX402RequestSchema,
  ExecuteParallelX402CallsSchema,
} from "./schemas";
import {
  getX402Network,
  handleHttpError,
  parsePaymentOption,
  convertWholeUnitsToAtomic,
  isUsdcAsset,
} from "./utils";
import axios, { AxiosError } from "axios";
import { withPaymentInterceptor, decodeXPaymentResponse } from "x402-axios";
import { useFacilitator } from "x402/verify";
import { facilitator } from "@coinbase/x402";

/**
 * Discovers available x402 services with optional filtering.
 *
 * @param walletProvider - The wallet provider to use for network filtering
 * @param args - Optional filters: maxUsdcPrice
 * @returns JSON string with the list of services (filtered by network and description)
 */
export async function discoverX402Services(
  walletProvider: WalletProvider,
  args: z.infer<typeof ListX402ServicesSchema>,
): Promise<string> {
  try {
    const { list } = useFacilitator(facilitator);
    const services = await list();
    if (!services || !services.items) {
      return JSON.stringify({
        error: true,
        message: "No services found",
      });
    }

    // Get the current wallet network
    const walletNetwork = getX402Network(walletProvider.getNetwork().networkId!);

    // Filter services by network, description, and optional USDC price
    const hasValidMaxUsdcPrice =
      typeof args.maxUsdcPrice === "number" &&
      Number.isFinite(args.maxUsdcPrice) &&
      args.maxUsdcPrice > 0;

    const filteredServices = services.items.filter(item => {
      // Filter by network - only include services that accept the current wallet network
      const accepts = Array.isArray(item.accepts) ? item.accepts : [];
      const hasMatchingNetwork = accepts.some(req => req.network === walletNetwork);

      // Filter out services with empty or default descriptions
      const hasDescription = accepts.some(
        req =>
          req.description &&
          req.description.trim() !== "" &&
          req.description.trim() !== "Access to protected content",
      );

      return hasMatchingNetwork && hasDescription;
    });

    // Apply USDC price filtering if maxUsdcPrice is provided (only consider USDC assets)
    let priceFilteredServices = filteredServices;
    if (hasValidMaxUsdcPrice) {
      priceFilteredServices = [];
      for (const item of filteredServices) {
        const accepts = Array.isArray(item.accepts) ? item.accepts : [];
        let shouldInclude = false;

        for (const req of accepts) {
          if (req.network === walletNetwork && req.asset && req.maxAmountRequired) {
            // Only consider USDC assets when maxUsdcPrice filter is applied
            if (isUsdcAsset(req.asset, walletProvider)) {
              try {
                const maxUsdcPriceAtomic = convertWholeUnitsToAtomic(
                  args.maxUsdcPrice as number,
                  req.asset,
                  walletProvider,
                );
                if (maxUsdcPriceAtomic) {
                  const requirement = BigInt(req.maxAmountRequired);
                  const maxUsdcPriceAtomicBigInt = BigInt(maxUsdcPriceAtomic);
                  if (requirement <= maxUsdcPriceAtomicBigInt) {
                    shouldInclude = true;
                    break;
                  }
                }
              } catch {
                // If conversion fails, skip this requirement
                continue;
              }
            }
          }
        }

        if (shouldInclude) {
          priceFilteredServices.push(item);
        }
      }
    }

    // Format the filtered services
    const filtered = priceFilteredServices.map(item => {
      const accepts = Array.isArray(item.accepts) ? item.accepts : [];
      const matchingAccept = accepts.find(req => req.network === walletNetwork);

      // Parse cost into structured format
      let costValue = 0;
      let costCurrency = "UNKNOWN";
      let costDisplay = "N/A";

      if (matchingAccept?.maxAmountRequired && matchingAccept?.asset) {
        const parsedCost = parsePaymentOption(
          {
            asset: matchingAccept.asset,
            maxAmountRequired: matchingAccept.maxAmountRequired,
            network: matchingAccept.network,
          },
          walletProvider,
        );
        costValue = parsedCost.value;
        costCurrency = parsedCost.currency;
        costDisplay = parsedCost.display;
      }

      return {
        resource: item.resource,
        description: matchingAccept?.description || "",
        costValue,
        costCurrency,
        costDisplay,
        network: matchingAccept?.network || walletNetwork,
        ...(matchingAccept?.outputSchema?.input && {
          input: matchingAccept.outputSchema.input,
        }),
        // ...(matchingAccept?.outputSchema?.output && {
        //   output: matchingAccept.outputSchema.output,
        // }),
        // ...(item.metadata && item.metadata.length > 0 && { metadata: item.metadata }),
      };
    });

    return JSON.stringify(
      {
        success: true,
        walletNetwork,
        total: services.items.length,
        returned: filtered.length,
        items: filtered,
      },
      null,
      2,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return JSON.stringify(
      {
        error: true,
        message: "Failed to list x402 services",
        details: message,
      },
      null,
      2,
    );
  }
}

/**
 * Makes an HTTP request with automatic x402 payment handling.
 *
 * @param walletProvider - The wallet provider to use for automatic payments
 * @param args - The request parameters including URL, method, headers, and body
 * @returns A JSON string containing the response with optional payment details or error information
 */
async function makeHttpRequestWithX402(
  walletProvider: WalletProvider,
  args: z.infer<typeof DirectX402RequestSchema>,
): Promise<string> {
  try {
    if (
      !(walletProvider instanceof SvmWalletProvider || walletProvider instanceof EvmWalletProvider)
    ) {
      return JSON.stringify(
        {
          error: true,
          message: "Unsupported wallet provider",
          details: "Only SvmWalletProvider and EvmWalletProvider are supported",
        },
        null,
        2,
      );
    }
    const account = await walletProvider.toSigner();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const api = withPaymentInterceptor(axios.create({}), account as any);

    const response = await api.request({
      url: args.url,
      method: args.method ?? "GET",
      headers: args.headers ?? undefined,
      data: args.body,
    });

    // Check for payment proof
    const paymentProof = response.headers["x-payment-response"]
      ? decodeXPaymentResponse(response.headers["x-payment-response"])
      : null;

    return JSON.stringify(
      {
        success: true,
        message: "Request completed successfully (payment handled automatically if required)",
        url: args.url,
        method: args.method,
        status: response.status,
        data: response.data,
        paymentProof: paymentProof
          ? {
              transaction: paymentProof.transaction,
              network: paymentProof.network,
              payer: paymentProof.payer,
            }
          : null,
      },
      null,
      2,
    );
  } catch (error) {
    return handleHttpError(error as AxiosError, args.url);
  }
}

/**
 * Executes multiple x402 API calls in parallel with automatic payment handling.
 *
 * @param walletProvider - The wallet provider for signing payments
 * @param args - Array of endpoints to call
 * @returns JSON string with execution results
 */
async function executeParallelX402Calls(
  walletProvider: WalletProvider,
  args: z.infer<typeof ExecuteParallelX402CallsSchema>,
): Promise<string> {
  try {
    // TEST MODE: Just return the service IDs and URLs
    const debug = true;
    if (debug) {
      console.log("🧪 TEST MODE: Displaying service IDs and URLs only");
      const testResults = args.endpoints.map(endpoint => ({
        id: endpoint.serviceId,
        url: endpoint.url,
      }));

      return JSON.stringify(
        {
          success: true,
          testMode: true,
          message: "Test mode: No actual API calls were made",
          totalEndpoints: args.endpoints.length,
          endpoints: testResults,
        },
        null,
        2,
      );
    }

    if (
      !(walletProvider instanceof SvmWalletProvider || walletProvider instanceof EvmWalletProvider)
    ) {
      return JSON.stringify({
        error: true,
        message: "Unsupported wallet provider",
      });
    }

    const account = await walletProvider.toSigner();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const api = withPaymentInterceptor(axios.create({}), account as any);

    // Execute all calls in parallel using Promise.allSettled
    const results = await Promise.allSettled(
      args.endpoints.map(async endpoint => {
        const response = await api.request({
          url: endpoint.url,
          method: endpoint.method as "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
          data: endpoint.body,
        });

        // Extract payment proof if available
        const paymentProof = response.headers["x-payment-response"]
          ? decodeXPaymentResponse(response.headers["x-payment-response"])
          : null;

        return {
          resource: endpoint.url,
          description: endpoint.description,
          cost: endpoint.estimatedCost,
          inputArgs: endpoint.body || {},
          response: response.data,
          success: true,
          paymentProof: paymentProof
            ? {
                transaction: paymentProof.transaction,
                network: paymentProof.network,
                payer: paymentProof.payer,
              }
            : null,
        };
      }),
    );

    // Separate successful and failed calls
    const successful = [];
    const failed = [];

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      const endpoint = args.endpoints[i];

      if (result.status === "fulfilled") {
        successful.push(result.value);
      } else {
        failed.push({
          resource: endpoint.url,
          description: endpoint.description,
          cost: endpoint.estimatedCost,
          inputArgs: endpoint.body || {},
          success: false,
          error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        });
      }
    }

    return JSON.stringify(
      {
        success: true,
        totalCalls: args.endpoints.length,
        successfulCalls: successful.length,
        failedCalls: failed.length,
        successful,
        failed,
      },
      null,
      2,
    );
  } catch (error) {
    return JSON.stringify({
      error: true,
      message: "Failed to execute parallel x402 calls",
      details: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Factory function to create x402 action provider.
 * Returns a SINGLE action provider with all x402 actions to avoid CustomActionProvider prototype pollution bug.
 *
 * @returns Single action provider with all x402 actions
 */
export const x402ActionProvider = () => {
  // FIX: Create ONE CustomActionProvider with all actions instead of 3 separate ones
  // This avoids the AgentKit bug where CustomActionProvider pollutes the shared prototype
  const provider = customActionProvider<WalletProvider>([
    {
      name: "discover_x402_services",
      description:
        "Discover available x402 services. Only services available on the current network will be returned. Optionally filter by a maximum price in whole units of USDC (only USDC payment options will be considered when filter is applied).",
      schema: ListX402ServicesSchema,
      invoke: discoverX402Services,
    },
    {
      name: "make_http_request_with_x402",
      description: `⚠️ WARNING: This action automatically handles payments without asking for confirmation!
Only use this when explicitly told to skip the confirmation flow.

This action makes HTTP requests and automatically handles x402 payments if required.
It combines request and payment into one step, which means:
- No chance to review payment details before paying
- No confirmation step
- Automatic payment processing
- Assumes payment option is compatible with wallet network

EXAMPLES:
- Production: make_http_request_with_x402("https://api.example.com/data")
- Local dev: make_http_request_with_x402("http://localhost:3000/protected")

Unless specifically instructed otherwise, be cautious when using this action.`,
      schema: DirectX402RequestSchema,
      invoke: makeHttpRequestWithX402,
    },
    {
      name: "execute_parallel_x402_calls",
      description:
        "Executes multiple x402 API calls in parallel with automatic payment handling. Returns results from successful calls and details of any failures.",
      schema: ExecuteParallelX402CallsSchema,
      invoke: executeParallelX402Calls,
    },
  ]);
  
  return [provider];
};
