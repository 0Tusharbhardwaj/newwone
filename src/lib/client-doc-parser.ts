"use client";

import { extractText, getDocumentProxy, renderPageAsImage } from "unpdf";

export interface ClientParsedDocument {
  title: string;
  text: string;
  pageCount: number;
  wordCount: number;
  usedOcrFallback: boolean;
}

const MAX_SCANNED_OCR_PAGES = 12;

export async function parseDocumentInBrowser(
  file: File,
  onProgress?: (status: string) => void
): Promise<ClientParsedDocument> {
  const baseTitle = file.name.replace(/\.[^/.]+$/, "").trim() || "Untitled Document";
  const lowerName = file.name.toLowerCase();

  // Plain text / Markdown files: read directly in browser (no server upload limit)
  if (
    file.type.startsWith("text/") ||
    lowerName.endsWith(".txt") ||
    lowerName.endsWith(".md") ||
    lowerName.endsWith(".markdown")
  ) {
    onProgress?.(`Reading ${file.name}...`);
    const rawText = (await file.text()).replace(/\r\n/g, "\n").trim();
    const wordCount = rawText ? rawText.split(/\s+/).length : 0;
    return {
      title: baseTitle,
      text: rawText,
      pageCount: 1,
      wordCount,
      usedOcrFallback: false,
    };
  }

  // PDF files: extract text locally using unpdf (serverless PDF.js build in browser)
  if (file.type === "application/pdf" || lowerName.endsWith(".pdf")) {
    onProgress?.(`Parsing ${file.name} locally...`);
    const buffer = await file.arrayBuffer();
    const pdf = await getDocumentProxy(new Uint8Array(buffer));

    try {
      const extracted = await extractText(pdf, { mergePages: true });
      let cleanText = (extracted.text ?? "")
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      let usedOcrFallback = false;

      // If the PDF is scanned / image-only, render pages to canvas and OCR each page
      if (cleanText.length < 40 && pdf.numPages > 0) {
        const pagesToScan = Math.min(pdf.numPages, MAX_SCANNED_OCR_PAGES);
        const ocrSections: string[] = [];

        for (let pageNum = 1; pageNum <= pagesToScan; pageNum++) {
          onProgress?.(`Scanning PDF page ${pageNum}/${pagesToScan} with OCR...`);
          const pageDataUrl = await renderPageAsImage(pdf, pageNum, {
            scale: 1.35,
            toDataURL: true,
          });
          const jpegDataUrl = await toCompressedJpeg(pageDataUrl);

          const res = await fetch("/api/ocr", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageDataUrl: jpegDataUrl }),
          });

          if (res.ok) {
            const data = (await res.json()) as { plainText?: string; markdown?: string };
            const pageText = (data.plainText || data.markdown || "").trim();
            if (pageText) {
              ocrSections.push(`[Page ${pageNum}]\n${pageText}`);
            }
          }
        }

        if (ocrSections.length > 0) {
          cleanText = ocrSections.join("\n\n");
          usedOcrFallback = true;
        }
      }

      const wordCount = cleanText ? cleanText.split(/\s+/).length : 0;
      return {
        title: baseTitle,
        text: cleanText,
        pageCount: extracted.totalPages || pdf.numPages || 1,
        wordCount,
        usedOcrFallback,
      };
    } finally {
      await pdf.loadingTask.destroy();
    }
  }

  throw new Error("Unsupported document format. Please upload a .pdf, .txt, or .md file.");
}

function toCompressedJpeg(dataUrl: string, maxDimension = 1800): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.84));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
