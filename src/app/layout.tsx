import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";
import "./globals.css";

export const metadata: Metadata = {
  title: "NoteLens AI — Handwritten Notes OCR, Document RAG & Voice Assistant",
  description:
    "Scan handwritten notes and whiteboards into structured Markdown, index documents for grounded RAG Q&A with highlighted sources, and capture voice notes or queries hands-free.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "NoteLens AI",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#4f46e5",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full font-sans antialiased bg-slate-50 text-slate-900">
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}
