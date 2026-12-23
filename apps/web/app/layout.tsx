import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { type ReactNode } from "react";

import "@/app/globals.css";
import { DraftProvider } from "@/components/draft-provider";
import { SiteHeader } from "@/components/site-header";
import { publicSiteOrigin } from "@/lib/public-document";

// Self-hosted from npm packages: the site makes no request to a font service.
const sans = localFont({
  src: "../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2",
  weight: "400 900",
  display: "swap",
  variable: "--font-sans"
});
const mono = localFont({
  src: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  display: "swap",
  preload: false,
  variable: "--font-mono"
});

const title = "connect.md: work, in Markdown";
const description = "Build a professional profile or resume in your browser. Keep it as one Markdown file, a web page, or JSON Resume.";

export const metadata: Metadata = {
  metadataBase: new URL(publicSiteOrigin()),
  title: { default: title, template: "%s · connect.md" },
  description,
  alternates: { canonical: "/" },
  // Title and description are left out here so that each page's own values fill its share card.
  openGraph: { type: "website", siteName: "connect.md" },
  twitter: { card: "summary_large_image" }
};

export const viewport: Viewport = { themeColor: "#07080a", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <DraftProvider>
          <a href="#main-content" className="skip-link">Skip to main content</a>
          <SiteHeader />
          <div id="main-content" tabIndex={-1}>{children}</div>
        </DraftProvider>
      </body>
    </html>
  );
}
