import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans", weight: ["400", "500", "600", "700"] });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["400", "500", "600"] });

const description = "Run one test set across several language models and see which is better, at what cost, and whether the gap is real.";

const PROVIDER_HOSTS = [
  "https://api.anthropic.com",
  "https://api.openai.com",
  "https://openrouter.ai",
  "https://api.groq.com",
  "https://generativelanguage.googleapis.com",
];

// A static site cannot give each script a one-time token, so inline scripts are allowed. Everything else is closed.
const CSP = [
  "default-src 'self'",
  // The development server needs eval for live reload. The built site does not get it.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  `connect-src 'self' ${PROVIDER_HOSTS.join(" ")}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

export const metadata: Metadata = {
  metadataBase: new URL("https://evals.thanush.app"),
  title: "Evals Side by Side",
  description,
  openGraph: { title: "Evals Side by Side", description, url: "https://evals.thanush.app", type: "website" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* The page may talk only to itself and to the model providers it lists. Keys can go nowhere else. */}
        <meta httpEquiv="Content-Security-Policy" content={CSP} />
        <meta name="referrer" content="no-referrer" />
      </head>
      <body className={cn("min-h-screen bg-background font-sans antialiased", geist.variable, geistMono.variable)}>
        <ThemeProvider attribute="class" defaultTheme="light">
          <TooltipProvider delayDuration={0}>
            <div className="mx-auto max-w-6xl px-5 py-10 sm:py-14">{children}</div>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
