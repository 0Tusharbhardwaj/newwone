import { NextRequest, NextResponse } from "next/server";
import { transcribeAudioNote } from "@/lib/ai-client";

const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const audio = formData.get("audio");

    if (!(audio instanceof Blob)) {
      return NextResponse.json({ error: "No audio file provided." }, { status: 400 });
    }

    if (audio.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Audio recording exceeds the 15 MB limit." },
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
