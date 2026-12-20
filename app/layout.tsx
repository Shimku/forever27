import type { Metadata } from "next";
import { Doto, IBM_Plex_Mono, Instrument_Sans } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const sans = Instrument_Sans({ subsets: ["latin"], variable: "--font-sans" });
const doto = Doto({ subsets: ["latin"], variable: "--font-doto" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  metadataBase: new URL("https://forever27.vercel.app"),
  title: "Forever27",
  description: "Leave one thing for 2027.",
  openGraph: {
    title: "Forever27",
    description: "Leave one thing for 2027.",
    url: "https://forever27.vercel.app",
    siteName: "Forever27",
    type: "website",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Forever27: a shared 2,027-cell wall of interactive AI widgets for 2027",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Forever27",
    description: "Leave one thing for 2027.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${sans.variable} ${doto.variable} ${mono.variable}`}>
        {children}
        <Script src="https://app.merryshipmas.com/u.js" data-project="forever27" strategy="afterInteractive" />
      </body>
    </html>
  );
}
