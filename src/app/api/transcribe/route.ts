import { NextRequest, NextResponse } from "next/server";
import { transcribeAudioNote } from "@/lib/ai-client";

export const maxDuration = 60;

// Keep safely below Vercel's 4.5 MB serverless request payload limit
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const audio = formData.get("audio");

    if (!(audio instanceof Blob)) {
      return NextResponse.json({ error: "No audio file provided." }, { status: 400 });
    }

    if (audio.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Audio recording exceeds the 4 MB upload limit." },
        { status: 400 }
      );
    }

    const arrayBuffer = await audio.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = audio.type || "audio/webm";

    const text = await transcribeAudioNote({ base64Data, mimeType });
    return NextResponse.json({ text });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Audio transcription failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
