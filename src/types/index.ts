export type DocumentKind = "scan" | "document" | "note";

export interface TextChunk {
  id: string;
  docId: string;
  docTitle: string;
  index: number;
  text: string;
  startChar: number;
  endChar: number;
  embedding?: number[];
}

export interface DocumentItem {
  id: string;
  title: string;
  kind: DocumentKind;
  mimeType: string;
  createdAt: number;
  updatedAt: number;
  imageDataUrl?: string;
  fileName?: string;
  pageCount?: number;
  markdown: string;
  plainText: string;
  indexed: boolean;
  chunkCount: number;
  wordCount: number;
}

export interface CitationSnippet {
  index: number;
  chunkId: string;
  docId: string;
  docTitle: string;
  snippet: string;
  startChar: number;
  endChar: number;
  score: number;
  matchedTerms: string[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: CitationSnippet[];
  createdAt: number;
  isVoice?: boolean;
}

export interface OcrResult {
  titleSuggestion: string;
  markdown: string;
  plainText: string;
}

export interface HighlightTarget {
  docId: string;
  snippet: string;
  startChar: number;
  endChar: number;
  matchedTerms: string[];
}
