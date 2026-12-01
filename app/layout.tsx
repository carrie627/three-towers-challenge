import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

const description =
  "A calm, beautiful 3D Tower of Hanoi puzzle. Move every disk to the third tower — simple rules, clever thinking.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Three Towers Challenge",
  description,
  applicationName: "Three Towers Challenge",
  openGraph: {
    title: "Three Towers Challenge",
    description: "A simple puzzle. A clever challenge.",
    type: "website",
    siteName: "Three Towers Challenge",
  },
  twitter: {
    card: "summary_large_image",
    title: "Three Towers Challenge",
    description: "A simple puzzle. A clever challenge.",
  },
};

export const viewport: Viewport = {
  themeColor: "#070b17",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
