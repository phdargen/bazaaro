import { AxiosError } from "axios";
import { formatUnits, parseUnits } from "viem";
import { EvmWalletProvider, SvmWalletProvider, WalletProvider } from "@coinbase/agentkit";

/**
 * Supported network types for x402 protocol
 */
export type X402Network = "base" | "base-sepolia" | "solana" | "solana-devnet";

/**
 * USDC token addresses for Solana networks
 */
const SOLANA_USDC_ADDRESSES = {
  "solana-devnet": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
  "solana-mainnet": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
} as const;

/**
 * USDC token addresses for EVM networks
 */
const EVM_USDC_ADDRESSES = {
  "base-mainnet": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  "base-sepolia": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
} as const;

/**
 * Converts the internal network ID to the format expected by the x402 protocol.
 *
 * @param networkId - The network ID to convert
 * @returns The network ID in x402 format
 */
export function getX402Network(networkId: string): X402Network | string {
  switch (networkId) {
    case "base-mainnet":
      return "base";
    case "base-sepolia":
      return "base-sepolia";
    case "solana-mainnet":
      return "solana";
    case "solana-devnet":
      return "solana-devnet";
    default:
      return networkId;
  }
}

/**
 * Helper method to handle HTTP errors consistently.
 *
 * @param error - The axios error to handle
 * @param url - The URL that was being accessed when the error occurred
 * @returns A JSON string containing formatted error details
 */
export function handleHttpError(error: AxiosError, url: string): string {
  if (error.response) {
    return JSON.stringify(
      {
        error: true,
        message: `HTTP ${error.response.status} error when accessing ${url}`,
        details: (error.response.data as { error?: string })?.error || error.response.statusText,
        suggestion: "Check if the URL is correct and the API is available.",
      },
      null,
      2,
    );
  }

  if (error.request) {
    return JSON.stringify(
      {
        error: true,
        message: `Network error when accessing ${url}`,
        details: error.message,
        suggestion: "Check your internet connection and verify the API endpoint is accessible.",
      },
      null,
      2,
    );
  }

  return JSON.stringify(
    {
      error: true,
      message: `Error making request to ${url}`,
      details: error.message,
      suggestion: "Please check the request parameters and try again.",
    },
    null,
    2,
  );
}

/**
 * Parsed cost information with separate value, currency, and display format.
 */
export interface ParsedCost {
  value: number;
  currency: string;
  display: string;
}

/**
 * Parses payment option into structured cost information.
 *
 * @param option - The payment option to parse
 * @param option.asset - The asset address or identifier
 * @param option.maxAmountRequired - The maximum amount required as atomic units
 * @param option.network - The network identifier
 * @param walletProvider - The wallet provider for network context
 * @returns Parsed cost with value, currency, and display format
 */
export function parsePaymentOption(
  option: { asset: string; maxAmountRequired: string; network: string },
  walletProvider: WalletProvider,
): ParsedCost {
  const { asset, maxAmountRequired, network } = option;

  // Check if this is an EVM network
  const walletNetwork = walletProvider.getNetwork();
  const isEvmNetwork = walletNetwork.protocolFamily === "evm";
  const isSvmNetwork = walletNetwork.protocolFamily === "svm";

  if (isEvmNetwork && walletProvider instanceof EvmWalletProvider) {
    const networkId = walletNetwork.networkId as keyof typeof EVM_USDC_ADDRESSES;
    const usdcAddress = EVM_USDC_ADDRESSES[networkId];

    if (usdcAddress && asset.toLowerCase() === usdcAddress.toLowerCase()) {
      const formattedAmount = formatUnits(BigInt(maxAmountRequired), 6);
      const numericValue = parseFloat(formattedAmount);
      return {
        value: numericValue,
        currency: "USDC",
        display: `${formattedAmount} USDC on ${network} network`,
      };
    }
  }

  if (isSvmNetwork && walletProvider instanceof SvmWalletProvider) {
    const networkId = walletNetwork.networkId as keyof typeof SOLANA_USDC_ADDRESSES;
    const usdcAddress = SOLANA_USDC_ADDRESSES[networkId];

    if (usdcAddress && asset === usdcAddress) {
      const formattedAmount = formatUnits(BigInt(maxAmountRequired), 6);
      const numericValue = parseFloat(formattedAmount);
      return {
        value: numericValue,
        currency: "USDC",
        display: `${formattedAmount} USDC on ${network} network`,
      };
    }
  }

  // Fallback to original format (unknown token)
  return {
    value: parseFloat(maxAmountRequired),
    currency: "UNKNOWN",
    display: `${asset} ${maxAmountRequired} on ${network} network`,
  };
}

/**
 * Formats a payment option into a human-readable string.
 *
 * @param option - The payment option to format
 * @param option.asset - The asset address or identifier
 * @param option.maxAmountRequired - The maximum amount required as atomic units
 * @param option.network - The network identifier
 * @param walletProvider - The wallet provider for network context
 * @returns A formatted string like "0.1 USDC on base"
 */
export function formatPaymentOption(
  option: { asset: string; maxAmountRequired: string; network: string },
  walletProvider: WalletProvider,
): string {
  return parsePaymentOption(option, walletProvider).display;
}

/**
 * Checks if an asset is USDC on any supported network.
 *
 * @param asset - The asset address or identifier
 * @param walletProvider - The wallet provider for network context
 * @returns True if the asset is USDC, false otherwise
 */
export function isUsdcAsset(asset: string, walletProvider: WalletProvider): boolean {
  const walletNetwork = walletProvider.getNetwork();
  const isEvmNetwork = walletNetwork.protocolFamily === "evm";
  const isSvmNetwork = walletNetwork.protocolFamily === "svm";

  if (isEvmNetwork && walletProvider instanceof EvmWalletProvider) {
    const networkId = walletNetwork.networkId as keyof typeof EVM_USDC_ADDRESSES;
    const usdcAddress = EVM_USDC_ADDRESSES[networkId];

    if (usdcAddress) {
      return asset.toLowerCase() === usdcAddress.toLowerCase();
    }
  }

  if (isSvmNetwork && walletProvider instanceof SvmWalletProvider) {
    const networkId = walletNetwork.networkId as keyof typeof SOLANA_USDC_ADDRESSES;
    const usdcAddress = SOLANA_USDC_ADDRESSES[networkId];

    if (usdcAddress) {
      return asset === usdcAddress;
    }
  }

  return false;
}

/**
 * Converts whole units to atomic units for a given asset.
 *
 * @param wholeUnits - The amount in whole units (e.g., 0.1 for 0.1 USDC)
 * @param asset - The asset address or identifier
 * @param walletProvider - The wallet provider for network context
 * @returns The amount in atomic units as a string, or null if conversion fails
 */
export function convertWholeUnitsToAtomic(
  wholeUnits: number,
  asset: string,
  walletProvider: WalletProvider,
): string | null {
  const walletNetwork = walletProvider.getNetwork();
  const isEvmNetwork = walletNetwork.protocolFamily === "evm";
  const isSvmNetwork = walletNetwork.protocolFamily === "svm";

  if (isEvmNetwork && walletProvider instanceof EvmWalletProvider) {
    const networkId = walletNetwork.networkId as keyof typeof EVM_USDC_ADDRESSES;
    const usdcAddress = EVM_USDC_ADDRESSES[networkId];

    if (usdcAddress && asset.toLowerCase() === usdcAddress.toLowerCase()) {
      return parseUnits(wholeUnits.toString(), 6).toString();
    }
  }

  if (isSvmNetwork && walletProvider instanceof SvmWalletProvider) {
    const networkId = walletNetwork.networkId as keyof typeof SOLANA_USDC_ADDRESSES;
    const usdcAddress = SOLANA_USDC_ADDRESSES[networkId];

    if (usdcAddress && asset === usdcAddress) {
      return parseUnits(wholeUnits.toString(), 6).toString();
    }
  }

  // Fallback to 18 decimals for unknown tokens
  return parseUnits(wholeUnits.toString(), 18).toString();
}
