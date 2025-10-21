"use client";

import { useState, useCallback } from "react";
import { useAccount } from "wagmi";
import { getWalletClient } from "wagmi/actions";
import { createConfig, http } from "@wagmi/core";
import { base } from "@wagmi/core/chains";
import { createClient } from "viem";
import { wrapFetchWithPayment } from "x402-fetch";
import {
  ConnectWallet,
  Wallet,
  WalletDropdown,
  WalletDropdownDisconnect,
} from "@coinbase/onchainkit/wallet";
import { Avatar, Name, Address } from "@coinbase/onchainkit/identity";
import ReactMarkdown from "react-markdown";

export default function Home() {
  const { address, isConnected, connector, chainId } = useAccount();
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const config = createConfig({
    chains: [base],
    client({ chain }) {
      return createClient({ chain, transport: http() });
    },
  });

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      
      if (!isConnected) {
        setError("Please connect your wallet first");
        return;
      }

      if (!prompt.trim()) {
        setError("Please enter a prompt");
        return;
      }

      setIsLoading(true);
      setError("");
      setResponse("");

      try {
        const walletClient = await getWalletClient(config, {
          account: address,
          chainId: chainId,
          connector: connector,
        });

        if (!walletClient) {
          setError("Wallet client not available");
          setIsLoading(false);
          return;
        }

        // Wrap fetch with x402 payment handling
        console.log("Wallet client:", walletClient);
        console.log("Wallet client type:", typeof walletClient);
        console.log("Wallet client chain:", walletClient?.chain);
        console.log("Wallet client account:", walletClient?.account);

        const fetchWithPayment = wrapFetchWithPayment(
          fetch,
          walletClient as unknown as Parameters<typeof wrapFetchWithPayment>[1]
        );

        console.log("fetching with payment for prompt:", prompt);

        const apiResponse = await fetchWithPayment("/api/solveTask", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt }),
        });

        console.log("API response status:", apiResponse.status);
        console.log("API response headers:", Object.fromEntries(apiResponse.headers.entries()));

        if (!apiResponse.ok) {
          const errorText = await apiResponse.text();
          console.error("API error response:", errorText);

          if (apiResponse.status === 402) {
            throw new Error(`Payment Required (402): ${errorText}`);
          } else {
            throw new Error(`HTTP error! status: ${apiResponse.status}, message: ${errorText}`);
          }
        }

        const data = await apiResponse.json();
        console.log("API response data:", data);
        setResponse(JSON.stringify(data, null, 2));
      } catch (err) {
        console.error("Error calling protected API:", err);
        setError(
          err instanceof Error ? err.message : "Unknown error occurred"
        );
      } finally {
        setIsLoading(false);
      }
    },
    [isConnected, address, chainId, connector, config, prompt]
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-gray-100 text-gray-900">
      <div className="max-w-4xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="mb-8 text-center">
          <img 
            src="/bazaaro.png" 
            alt="Bazaaro Logo" 
            className="w-32 h-32 mx-auto mb-4 rounded-3xl shadow-lg"
          />
          <h1 className="text-4xl font-bold mb-2 text-gray-900">Bazaaro API</h1>
        </div>

        {/* Wallet Connection */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <Wallet className="w-full">
            <ConnectWallet className="w-full py-3">
              <Avatar className="h-5 w-5 opacity-80" />
              <Name className="opacity-80 text-sm" />
            </ConnectWallet>
            <WalletDropdown>
              <WalletDropdownDisconnect className="opacity-80" />
            </WalletDropdown>
          </Wallet>
          
          {isConnected && (
            <div className="mt-4 p-3 bg-green-50 rounded-lg">
              <p className="text-sm text-green-900 font-medium">
                Connected: <Address address={address} />
              </p>
            </div>
          )}
        </div>

        {/* API Testing Form */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <form onSubmit={handleSubmit}>
            <div className="mb-4">
              <label
                htmlFor="prompt"
                className="block text-sm font-medium text-gray-700 mb-2"
              >
                Enter your prompt:
              </label>
              <input
                id="prompt"
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g., Generate an image of a cat"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                disabled={isLoading}
              />
            </div>

            <button
              type="submit"
              disabled={!isConnected || isLoading || !prompt.trim()}
              className={`w-full py-3 px-4 rounded-lg font-medium transition-colors ${
                !isConnected || isLoading || !prompt.trim()
                  ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                  : "bg-blue-600 text-white hover:bg-blue-700"
              }`}
            >
              {isLoading ? "Processing..." : `Send Request ($${process.env.NEXT_PUBLIC_SOLVE_TASK_PRICE})`}
            </button>
          </form>
        </div>

        {/* Response Display */}
        {response && (() => {
          try {
            const data = JSON.parse(response);
            const finalAnswer = data.response;
            
            return (
              <>
                {/* Markdown Answer */}
                {finalAnswer && (
                  <div className="bg-white rounded-lg shadow-md p-6 mb-6">
                    <h2 className="text-xl font-semibold mb-4 text-gray-900">Answer</h2>
                    <div className="prose prose-sm max-w-none prose-headings:text-gray-900 prose-p:text-gray-700 prose-strong:text-gray-900 prose-code:text-gray-800 prose-pre:bg-gray-50">
                      <ReactMarkdown>{finalAnswer}</ReactMarkdown>
                    </div>
                  </div>
                )}

                {/* Services Used Summary */}
                {data.services && data.services.length > 0 && (
                  <div className="bg-white rounded-lg shadow-md p-6 mb-6">
                    <h2 className="text-xl font-semibold mb-4 text-gray-900">
                      Services Used ({data.servicesUsed}) - Total Cost: {data.totalCost}
                    </h2>
                    <div className="space-y-3">
                      {data.services.map((service: any, index: number) => (
                        <div key={index} className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-sm font-medium text-gray-900">{service.description}</p>
                          <p className="text-xs text-gray-600 mt-1">Cost: {service.cost}</p>
                          <p className="text-xs text-gray-500 mt-1 truncate">{service.resource}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                
                {/* Full JSON Metadata */}
                <div className="bg-white rounded-lg shadow-md p-6">
                  <h2 className="text-xl font-semibold mb-4 text-gray-900">Full Response Metadata</h2>
                  <pre className="bg-gray-50 p-4 rounded-lg overflow-x-auto text-sm text-gray-800">
                    {JSON.stringify(data, null, 2)}
                  </pre>
                </div>
              </>
            );
          } catch (e) {
            // Fallback if JSON parsing fails
            return (
              <div className="bg-white rounded-lg shadow-md p-6">
                <h2 className="text-xl font-semibold mb-4 text-gray-900">Response</h2>
                <pre className="bg-gray-50 p-4 rounded-lg overflow-x-auto text-sm text-gray-800">
                  {response}
                </pre>
              </div>
            );
          }
        })()}

      </div>
    </div>
  );
}
