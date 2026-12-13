import type { CitationSnippet, TextChunk } from "@/types";

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from",
  "had", "has", "have", "he", "her", "his", "how", "i", "in", "is", "it",
  "its", "me", "my", "of", "on", "or", "our", "she", "that", "the", "their",
  "them", "there", "these", "they", "this", "to", "us", "was", "we", "were",
  "what", "when", "where", "which", "who", "why", "will", "with", "you", "your",
]);

/**
 * Split a document into overlapping chunks while tracking character offsets
 * so matched RAG snippets can be highlighted inside the document editor.
 */
export function chunkText(
  rawText: string,
  docId: string,
  docTitle: string,
  maxChars = 750,
  overlap = 120
): TextChunk[] {
  const text = rawText.replace(/\r\n/g, "\n").trim();
  if (!text) return [];

  const chunks: TextChunk[] = [];
  let cursor = 0;
  let chunkIndex = 0;

  while (cursor < text.length) {
    let end = Math.min(cursor + maxChars, text.length);

    if (end < text.length) {
      // Prefer breaking on a paragraph or sentence boundary near the end of the window
      const searchStart = Math.max(cursor + Math.floor(maxChars * 0.55), cursor);
      const slice = text.slice(searchStart, end);

      const paraBreak = slice.lastIndexOf("\n\n");
      const lineBreak = slice.lastIndexOf("\n");
      const sentenceBreak = Math.max(
        slice.lastIndexOf(". "),
        slice.lastIndexOf("? "),
        slice.lastIndexOf("! ")
      );

      if (paraBreak > 0) {
        end = searchStart + paraBreak + 2;
      } else if (sentenceBreak > 0) {
        end = searchStart + sentenceBreak + 2;
      } else if (lineBreak > 0) {
        end = searchStart + lineBreak + 1;
      } else {
        const spaceBreak = slice.lastIndexOf(" ");
        if (spaceBreak > 0) {
          end = searchStart + spaceBreak + 1;
        }
      }
    }

    const chunkBody = text.slice(cursor, end).trim();
    if (chunkBody.length > 0) {
      chunks.push({
        id: `${docId}::chunk-${chunkIndex}`,
        docId,
        docTitle,
        index: chunkIndex,
        text: chunkBody,
        startChar: cursor,
        endChar: end,
      });
      chunkIndex += 1;
    }

    if (end >= text.length) break;
    cursor = Math.max(end - overlap, cursor + 1);
  }

  return chunks;
}

export function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function lexicalOverlapScore(queryTokens: string[], docText: string): {
  score: number;
  matchedTerms: string[];
} {
  if (queryTokens.length === 0) return { score: 0, matchedTerms: [] };
  const docLower = docText.toLowerCase();
  const docTokens = new Set(tokenize(docText));
  const matchedSet = new Set<string>();

  let hits = 0;
  for (const term of queryTokens) {
    if (docTokens.has(term) || docLower.includes(term)) {
      hits += 1;
      matchedSet.add(term);
    }
  }

  const coverage = hits / queryTokens.length;
  // Boost slightly if the exact phrase appears
  const phrase = queryTokens.join(" ");
  const phraseBonus = phrase.length > 4 && docLower.includes(phrase) ? 0.2 : 0;

  return {
    score: Math.min(1, coverage + phraseBonus),
    matchedTerms: Array.from(matchedSet),
  };
}

/**
 * Retrieve top-K relevant chunks using hybrid dense-vector + lexical scoring.
 * Falls back cleanly to pure lexical scoring if embeddings are unavailable.
 */
export function retrieveRelevantChunks(
  query: string,
  chunks: TextChunk[],
  queryEmbedding: number[] | null,
  topK = 5
): CitationSnippet[] {
  if (chunks.length === 0) return [];

  const queryTokens = tokenize(query);

  const scored = chunks.map((chunk) => {
    const lexical = lexicalOverlapScore(queryTokens, chunk.text);
    const hasVectors =
      queryEmbedding !== null &&
      Array.isArray(chunk.embedding) &&
      chunk.embedding.length === queryEmbedding.length;

    const vectorScore = hasVectors
      ? Math.max(0, cosineSimilarity(queryEmbedding!, chunk.embedding!))
      : 0;

    const combinedScore = hasVectors
      ? vectorScore * 0.72 + lexical.score * 0.28
      : lexical.score;

    return {
      chunk,
      score: combinedScore,
      matchedTerms: lexical.matchedTerms,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const topScore = scored[0]?.score ?? 0;
  const relevant = scored.filter((item, idx) => {
    if (idx === 0) return true;
    if (item.matchedTerms.length > 0) return true;
    return item.score >= Math.max(0.32, topScore * 0.6);
  });

  const top = relevant.slice(0, topK);

  return top.map((item, idx) => ({
    index: idx + 1,
    chunkId: item.chunk.id,
    docId: item.chunk.docId,
    docTitle: item.chunk.docTitle,
    snippet: item.chunk.text,
    startChar: item.chunk.startChar,
    endChar: item.chunk.endChar,
    score: Number(item.score.toFixed(4)),
    matchedTerms: item.matchedTerms,
  }));
}

/**
 * In-memory server vector store keyed by docId.
 * Kept on globalThis so Next.js dev hot-reloads preserve indexed documents.
 */
const globalForStore = globalThis as unknown as {
  __notelensVectorStore?: Map<string, TextChunk[]>;
};

export function getServerVectorStore(): Map<string, TextChunk[]> {
  if (!globalForStore.__notelensVectorStore) {
    globalForStore.__notelensVectorStore = new Map<string, TextChunk[]>();
  }
  return globalForStore.__notelensVectorStore;
}
