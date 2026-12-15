import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const SITE_TITLE =
  "TokenSave — Track Real LLM Prompt Compression & Token Savings";
const SITE_DESCRIPTION =
  "Drop-in OpenAI & Anthropic compatible API proxy with real-time telemetry. Prove exact token and dollar savings from LLMLingua, RAG pruning, and context optimization.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    type: "website",
    siteName: "TokenSave",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark overflow-x-hidden" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen w-full overflow-x-hidden bg-zinc-950 font-sans text-zinc-100"
      >
        {children}
        <Analytics />
      </body>
    </html>
  );
}
