import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import { HOME_DESCRIPTION, HOME_TITLE, SITE_KEYWORDS, SITE_URL } from "@/lib/seo/site";
import { SwRegistrar } from "@/components/SwRegistrar";
import { SearchHost } from "@/components/SearchHost";
import { CONTRAST_COOKIE } from "@/lib/user-prefs";
import "./globals.css";
import "./nav.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-mono",
});

// Root defaults. Every indexable page overrides title, description,
// canonical and social cards via pageMeta() (lib/seo/site.ts); these
// cover anything that does not.
const TITLE = HOME_TITLE;
const DESCRIPTION = HOME_DESCRIPTION;
const SOCIAL_DESCRIPTION =
  "Live aircraft tracker for Washington state riders.";

export const metadata: Metadata = {
  // Canonical origin is the www host whatever deployment renders the
  // page, so canonicals and og:image URLs never point at a preview.
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s · SmokySignal" },
  description: DESCRIPTION,
  applicationName: "SmokySignal",
  keywords: [...SITE_KEYWORDS],
  creator: "SmokySignal",
  formatDetection: { telephone: false, address: false, email: false },
  manifest: "/manifest.json",
  // Takeoff feeds (app/feed.xml, app/rss.xml) for readers and RSS bots.
  alternates: {
    types: {
      "application/atom+xml": [{ url: "/feed.xml", title: "SmokySignal takeoffs (Atom)" }],
      "application/rss+xml": [{ url: "/rss.xml", title: "SmokySignal takeoffs (RSS)" }],
    },
  },
  // iOS PWA standalone-mode flags. Without these the home-screen install
  // launches in a degraded "kinda-Safari" shell — wrong status bar, no
  // app-icon label fallback, brand voice broken on first paint.
  appleWebApp: {
    capable: true,
    title: "SmokySignal",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/favicon.svg", type: "image/svg+xml" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-96.png", sizes: "96x96", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
    other: [
      { rel: "mask-icon", url: "/icons/safari-pinned-tab.svg", color: "#f5b840" },
    ],
  },
  openGraph: {
    title: TITLE,
    description: SOCIAL_DESCRIPTION,
    type: "website",
    siteName: "SmokySignal",
    locale: "en_US",
    url: "/",
    images: [
      { url: "/icons/og-image.png", width: 1200, height: 630, alt: "SmokySignal" },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: SOCIAL_DESCRIPTION,
    images: ["/icons/og-image.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0D10",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Contrast pref (lib/user-prefs.ts) applied before first paint. Reading the
// cookie here with cookies() made every route dynamic, so no page could be
// static or ISR. components/ContrastSync.tsx re-applies it after a change.
const CONTRAST_SCRIPT = `try{var m=document.cookie.match(/(?:^|; *)${CONTRAST_COOKIE}=([^;]*)/);document.body.setAttribute("data-contrast",m&&m[1]==="high"?"high":"normal")}catch(e){}`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // suppressHydrationWarning: the (tabs) layout sets data-ss-nav on
    // <html> before hydration (the collapsed-sidebar choice).
    <html lang="en" className={`${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      {/* suppressHydrationWarning: CONTRAST_SCRIPT sets data-contrast on
          <body> before hydration. */}
      <body className="ss-app bg-ss-bg0 text-ss-fg0" suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: CONTRAST_SCRIPT }} />
        {/* No TooltipProvider here: each <Tooltip> brings its own, so pages
            without tooltips never load the library. */}
        {children}
        <SwRegistrar />
        <SearchHost />
        <Analytics />
      </body>
    </html>
  );
}
