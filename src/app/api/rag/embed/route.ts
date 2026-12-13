import { NextRequest, NextResponse } from "next/server";
import { embedTexts } from "@/lib/ai-client";

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { text?: string };
    const text = body.text?.trim();
    if (!text) {
      return NextResponse.json({ error: "Text cannot be empty." }, { status: 400 });
    }

    const [embedding] = await embedTexts([text]);
    return NextResponse.json({ embedding: embedding ?? null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to embed query.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
