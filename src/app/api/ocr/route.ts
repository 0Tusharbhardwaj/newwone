import { NextRequest, NextResponse } from "next/server";
import { extractHandwritingFromImage } from "@/lib/ai-client";

export const maxDuration = 60;

// Keep safely below Vercel's 4.5 MB serverless request payload limit
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function parseDataUrl(dataUrl: string): { base64Data: string; mimeType: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mimeType: match[1],
    base64Data: match[2],
  };
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let base64Data = "";
    let mimeType = "image/png";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "No image file provided." }, { status: 400 });
      }
      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: "Image exceeds the 4 MB upload limit." },
          { status: 400 }
        );
      }
      const arrayBuffer = await file.arrayBuffer();
      base64Data = Buffer.from(arrayBuffer).toString("base64");
      mimeType = file.type || "image/png";
    } else {
      const body = (await request.json()) as {
        imageDataUrl?: string;
        base64Data?: string;
        mimeType?: string;
      };

      if (body.imageDataUrl) {
        const parsed = parseDataUrl(body.imageDataUrl);
        if (!parsed) {
          return NextResponse.json({ error: "Invalid image data URL." }, { status: 400 });
        }
        base64Data = parsed.base64Data;
        mimeType = parsed.mimeType;
      } else if (body.base64Data) {
        base64Data = body.base64Data;
        mimeType = body.mimeType || "image/png";
      } else {
        return NextResponse.json({ error: "Missing image payload." }, { status: 400 });
      }
    }

    if (!mimeType.startsWith("image/")) {
      return NextResponse.json(
        { error: "Uploaded file must be an image (PNG, JPG, WebP)." },
        { status: 400 }
      );
    }

    const result = await extractHandwritingFromImage({ base64Data, mimeType });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR processing failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
