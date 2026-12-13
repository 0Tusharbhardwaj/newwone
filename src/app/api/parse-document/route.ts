import { NextRequest, NextResponse } from "next/server";
import { parseUploadedDocument } from "@/lib/pdf";

export const maxDuration = 60;

// Keep safely below Vercel's 4.5 MB serverless request payload limit
const MAX_DOC_BYTES = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No document file provided." }, { status: 400 });
    }

    if (file.size > MAX_DOC_BYTES) {
      return NextResponse.json(
        { error: "Document exceeds the 4 MB upload limit (Vercel serverless limit is 4.5 MB)." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const parsed = await parseUploadedDocument(file.name, file.type, buffer);

    if (!parsed.text) {
      return NextResponse.json(
        {
          error:
            "Could not extract readable text from this file. If it is a scanned PDF, add GEMINI_API_KEY in .env.local or upload page images.",
        },
        { status: 422 }
      );
    }

    return NextResponse.json(parsed);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to parse uploaded document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
