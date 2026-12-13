import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NoteLens AI — Handwritten Notes OCR, Document RAG & Voice Assistant",
  description:
    "Scan handwritten notes and whiteboards into structured Markdown, index documents for grounded RAG Q&A with highlighted sources, and capture voice notes or queries hands-free.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="h-full font-sans antialiased bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
