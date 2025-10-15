import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: 'Bazaaro',
  description: 'Bazaaro - The x402 aggregator',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        {/* Favicon for all browsers */}
        <link rel="icon" href="/assets/bazaaro.png" type="image/png" sizes="any" />

        {/* Apple (iOS/iPadOS) home screen icon */}
        <link rel="apple-touch-icon" href="/assets/bazaaro.png" sizes="180x180" />

        {/* Web app manifest (optional for PWA support) */}
        <link rel="manifest" href="/site.webmanifest" />

        {/* Optional: set the app title for iOS */}
        <meta name="apple-mobile-web-app-title" content="Bazaaro" />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
