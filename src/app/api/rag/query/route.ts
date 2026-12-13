import { NextRequest, NextResponse } from "next/server";
import { embedTexts, generateGroundedRagAnswer } from "@/lib/ai-client";
import { getServerVectorStore, retrieveRelevantChunks } from "@/lib/rag";
import type { ChatMessage, CitationSnippet, TextChunk } from "@/types";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      query?: string;
      docIds?: string[];
      chunks?: TextChunk[];
      citations?: CitationSnippet[];
      history?: Array<Pick<ChatMessage, "role" | "content">>;
      topK?: number;
    };

    const query = body.query?.trim();
    if (!query) {
      return NextResponse.json({ error: "Query cannot be empty." }, { status: 400 });
    }

    let citations: CitationSnippet[] = [];

    if (Array.isArray(body.citations) && body.citations.length > 0) {
      citations = body.citations;
    } else {
      let candidateChunks: TextChunk[] = [];
      const allowedDocIds =
        Array.isArray(body.docIds) && body.docIds.length > 0
          ? new Set(body.docIds)
          : null;

      if (Array.isArray(body.chunks) && body.chunks.length > 0) {
        candidateChunks = allowedDocIds
          ? body.chunks.filter((c) => allowedDocIds.has(c.docId))
          : body.chunks;
      } else {
        const store = getServerVectorStore();
        for (const [docId, docChunks] of store.entries()) {
          if (!allowedDocIds || allowedDocIds.has(docId)) {
            candidateChunks.push(...docChunks);
          }
        }
      }

      if (candidateChunks.length === 0) {
        return NextResponse.json({
          answer:
            "No indexed notes or documents were found in your knowledge base. Scan or upload a document and click \"Index for RAG\" first.",
          citations: [],
        });
      }

      const needsVectorQuery = candidateChunks.some(
        (c) => Array.isArray(c.embedding) && c.embedding.length > 0
      );

      let queryEmbedding: number[] | null = null;
      if (needsVectorQuery) {
        const [vec] = await embedTexts([query]);
        queryEmbedding = vec ?? null;
      }

      const topK = Math.min(Math.max(body.topK ?? 5, 1), 10);
      citations = retrieveRelevantChunks(
        query,
        candidateChunks,
        queryEmbedding,
        topK
      );
    }

    const answer = await generateGroundedRagAnswer({
      query,
      citations,
      history: body.history ?? [],
    });

    return NextResponse.json({
      answer,
      citations,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "RAG query failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
