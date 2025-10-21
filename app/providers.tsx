'use client';

import { base } from 'wagmi/chains';
import { OnchainKitProvider } from '@coinbase/onchainkit';
import type { ReactNode } from 'react';

export function Providers(props: { children: ReactNode }) {
  return (
    <OnchainKitProvider
      apiKey={process.env.NEXT_PUBLIC_ONCHAINKIT_API_KEY}
      chain={base}
      config={{
        appearance: {
          mode: "auto",
          logo: "https://bazaaro-agent.vercel.app/bazaaro.png",
          name: "Bazaaro",
          theme: 'default',
        },
        wallet: {
          display: "modal", // 'modal' | 'drawer'
          preference: 'all', // 'all' | 'smartWalletOnly' | 'eoaOnly'
          supportedWallets: {
            rabby: true,
          },
        },
      }}
    >
      {props.children}
    </OnchainKitProvider>
  );
}

