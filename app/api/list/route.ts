import { NextRequest, NextResponse } from "next/server";
import { getCachedServices } from "@/lib/redis/x402Cache";

/**
 * API endpoint that returns cached x402 services from Redis.
 * Lists available x402 services with optional filtering by maximum USDC price.
 *
 * @param request - The Next.js request object
 * @returns JSON response with cached x402 services
 */
export async function GET(request: NextRequest) {
  try {
    // Parse query parameters
    const url = new URL(request.url);
    const maxUsdcPriceParam = url.searchParams.get("maxUsdcPrice");

    // Load services from Redis cache
    const cachedData = await getCachedServices();
    if (!cachedData || !cachedData.items) {
      return NextResponse.json(
        {
          success: false,
          error: "Service cache unavailable",
          details: "Could not load x402 services from cache. Cache may need to be refreshed.",
        },
        { status: 503 },
      );
    }

    // Filter by maxUsdcPrice if provided
    let filteredItems = cachedData.items;
    if (maxUsdcPriceParam) {
      const maxUsdcPrice = parseFloat(maxUsdcPriceParam);
      if (isNaN(maxUsdcPrice) || maxUsdcPrice <= 0) {
        return NextResponse.json(
          { error: "maxUsdcPrice must be a positive number" },
          { status: 400 },
        );
      }
      filteredItems = cachedData.items.filter(service => service.costValue <= maxUsdcPrice);
    }

    // Return the cached services
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      items: filteredItems,
      totalCount: filteredItems.length,
      cacheTimestamp: cachedData.timestamp,
    });
  } catch (error) {
    console.error("Error in list API:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}

/**
 * API endpoint that returns cached x402 services from Redis via POST.
 * Alternative to GET for clients that need to send complex filtering parameters.
 *
 * @param request - The Next.js request object
 * @returns JSON response with cached x402 services
 */
export async function POST(request: NextRequest) {
  try {
    // Parse the request body
    const body = await request.json();
    const { maxUsdcPrice } = body;

    // Load services from Redis cache
    const cachedData = await getCachedServices();
    if (!cachedData || !cachedData.items) {
      return NextResponse.json(
        {
          success: false,
          error: "Service cache unavailable",
          details: "Could not load x402 services from cache. Cache may need to be refreshed.",
        },
        { status: 503 },
      );
    }

    // Filter by maxUsdcPrice if provided
    let filteredItems = cachedData.items;
    if (maxUsdcPrice !== undefined) {
      if (typeof maxUsdcPrice !== "number" || maxUsdcPrice <= 0) {
        return NextResponse.json(
          { error: "maxUsdcPrice must be a positive number" },
          { status: 400 },
        );
      }
      filteredItems = cachedData.items.filter(service => service.costValue <= maxUsdcPrice);
    }

    // Return the cached services
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      items: filteredItems,
      totalCount: filteredItems.length,
      cacheTimestamp: cachedData.timestamp,
    });
  } catch (error) {
    console.error("Error in list API:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
