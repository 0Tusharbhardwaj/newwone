import { NextResponse } from "next/server";
import { getAiProviderStatus } from "@/lib/ai-client";

export async function GET() {
  const status = getAiProviderStatus();
  return NextResponse.json({
    ok: true,
    ...status,
  });
}
