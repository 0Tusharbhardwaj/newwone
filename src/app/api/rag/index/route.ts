import { NextRequest, NextResponse } from "next/server";
import { embedTexts } from "@/lib/ai-client";
import { chunkText, getServerVectorStore } from "@/lib/rag";

export const maxDuration = 60;

const EMBED_BATCH_SIZE = 20;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      docId?: string;
      docTitle?: string;
      text?: string;
    };

    const docId = body.docId?.trim();
    const docTitle = body.docTitle?.trim() || "Untitled Note";
    const text = body.text?.trim() || "";

    if (!docId || !text) {
      return NextResponse.json(
        { error: "Both docId and non-empty text are required for indexing." },
        { status: 400 }
      );
    }

    const chunks = chunkText(text, docId, docTitle);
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

    getServerVectorStore().set(docId, chunks);

    return NextResponse.json({
      docId,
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
