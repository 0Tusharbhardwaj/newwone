import { NextRequest, NextResponse } from "next/server";
import { embedTexts } from "@/lib/ai-client";
import { chunkText, getServerVectorStore } from "@/lib/rag";
import type { TextChunk } from "@/types";

export const maxDuration = 60;

const EMBED_BATCH_SIZE = 20;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      docId?: string;
      docTitle?: string;
      text?: string;
      chunks?: TextChunk[];
      append?: boolean;
    };

    const docId = body.docId?.trim();
    const docTitle = body.docTitle?.trim() || "Untitled Note";
    const text = body.text?.trim() || "";

    let chunks: TextChunk[] = [];
    if (Array.isArray(body.chunks) && body.chunks.length > 0) {
      chunks = body.chunks;
    } else if (docId && text) {
      chunks = chunkText(text, docId, docTitle);
    } else {
      return NextResponse.json(
        { error: "Provide either (docId and text) or pre-chunked chunks." },
        { status: 400 }
      );
    }

    let hasEmbeddings = false;

    for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
      const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
      const vectors = await embedTexts(batch.map((c) => c.text));
      batch.forEach((chunk, idx) => {
        const vec = vectors[idx];
        if (vec && vec.length > 0) {
          chunk.embedding = vec;
          hasEmbeddings = true;
        }
      });
    }

    const storeKey = docId || chunks[0]?.docId;
    if (storeKey) {
      const store = getServerVectorStore();
      const existing = body.append ? store.get(storeKey) ?? [] : [];
      store.set(storeKey, [...existing, ...chunks]);
    }

    return NextResponse.json({
      docId: storeKey,
      chunkCount: chunks.length,
      hasEmbeddings,
      chunks,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to index document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const docId = request.nextUrl.searchParams.get("docId");
  if (docId) {
    getServerVectorStore().delete(docId);
  }
  return NextResponse.json({ ok: true });
}
