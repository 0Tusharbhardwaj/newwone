import { extractText } from "unpdf";
import { extractTextFromScannedPdf, getAiProviderStatus } from "@/lib/ai-client";

export interface ParsedDocumentResult {
  title: string;
  text: string;
  pageCount: number;
  wordCount: number;
  usedOcrFallback: boolean;
}

export async function parseUploadedDocument(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<ParsedDocumentResult> {
  const baseTitle = fileName.replace(/\.[^/.]+$/, "").trim() || "Untitled Document";
  const lowerName = fileName.toLowerCase();

  // Plain text / Markdown files
  if (
    mimeType.startsWith("text/") ||
    lowerName.endsWith(".txt") ||
    lowerName.endsWith(".md") ||
    lowerName.endsWith(".markdown")
  ) {
    const rawText = buffer.toString("utf-8").replace(/\r\n/g, "\n").trim();
    const wordCount = rawText ? rawText.split(/\s+/).length : 0;
    return {
      title: baseTitle,
      text: rawText,
      pageCount: 1,
      wordCount,
      usedOcrFallback: false,
    };
  }

  // PDF files
  if (mimeType === "application/pdf" || lowerName.endsWith(".pdf")) {
    const uint8 = new Uint8Array(buffer);
    const extracted = await extractText(uint8, { mergePages: true });
    let cleanText = (extracted.text ?? "")
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    let usedOcrFallback = false;

    // If the PDF is scanned / image-based, fall back to Gemini multimodal PDF OCR
    if (cleanText.length < 40 && getAiProviderStatus().hasGemini) {
      try {
        const ocrText = await extractTextFromScannedPdf({
          base64Data: buffer.toString("base64"),
          mimeType: "application/pdf",
        });
        if (ocrText.length > cleanText.length) {
          cleanText = ocrText;
          usedOcrFallback = true;
        }
      } catch {
        // Keep whatever text unpdf extracted
      }
    }

    const wordCount = cleanText ? cleanText.split(/\s+/).length : 0;
    return {
      title: baseTitle,
      text: cleanText,
      pageCount: extracted.totalPages || 1,
      wordCount,
      usedOcrFallback,
    };
  }

  throw new Error("Unsupported document format. Please upload a .pdf, .txt, or .md file.");
}
