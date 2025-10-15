import { NextRequest, NextResponse } from "next/server";

/**
 * Protected API endpoint that requires x402 payment to access.
 * Takes a prompt as input and returns it (for testing purposes).
 *
 * @param request - The Next.js request object
 * @returns JSON response with the prompt or error
 */
export async function POST(request: NextRequest) {
  try {
    // Parse the request body to get the prompt
    const body = await request.json();
    const { prompt } = body;

    if (!prompt) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    // For testing, we just return the prompt back
    return NextResponse.json({
      success: true,
      prompt,
      response: `You sent: ${prompt}`,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error in protected API:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
