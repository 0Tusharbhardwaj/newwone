import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import type { ChatMessage, CitationSnippet, OcrResult } from "@/types";

const DEFAULT_VISION_MODEL = process.env.GEMINI_VISION_MODEL || "gemini-3.5-flash-lite";
const DEFAULT_CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite";
const DEFAULT_EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2";

const FALLBACK_FLASH_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
];

const FALLBACK_EMBEDDING_MODELS = [
  "gemini-embedding-2",
  "gemini-embedding-001",
  "text-embedding-004",
];

const OPENROUTER_VISION_MODEL =
  process.env.OPENROUTER_VISION_MODEL || "google/gemini-2.5-flash";
const OPENROUTER_CHAT_MODEL =
  process.env.OPENROUTER_CHAT_MODEL || "google/gemini-2.5-flash";

const globalModelCache = globalThis as unknown as {
  __notelensWorkingGenModel?: string;
  __notelensWorkingEmbedModel?: string;
};

function isModelUnavailableError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.includes("404") ||
    /not found/i.test(message) ||
    /no longer available/i.test(message) ||
    /deprecated/i.test(message) ||
    /not supported for generateContent/i.test(message)
  );
}

async function discoverFallbackGeminiModel(ai: GoogleGenAI): Promise<string[]> {
  try {
    const pager = await ai.models.list();
    const discovered: string[] = [];
    for await (const model of pager) {
      const name = (model.name || "").replace(/^models\//, "");
      const actions = model.supportedActions || [];
      if (
        name.startsWith("gemini") &&
        (actions.length === 0 || actions.includes("generateContent")) &&
        !/embedding|tts|imagen|veo|robotics|computer-use/i.test(name)
      ) {
        discovered.push(name);
      }
      if (discovered.length >= 20) break;
    }
    // Prefer flash / lite models first for speed
    discovered.sort((a, b) => {
      const aFlash = /flash|hydrogen/i.test(a) ? 0 : 1;
      const bFlash = /flash|hydrogen/i.test(b) ? 0 : 1;
      return aFlash - bFlash;
    });
    return discovered;
  } catch {
    return [];
  }
}

async function generateWithGeminiFallback(
  ai: GoogleGenAI,
  preferredModel: string,
  params: Omit<GenerateContentParameters, "model">
) {
  const candidates = Array.from(
    new Set(
      [
        globalModelCache.__notelensWorkingGenModel,
        preferredModel,
        ...FALLBACK_FLASH_MODELS,
      ].filter((m): m is string => Boolean(m))
    )
  );

  let lastError: unknown = null;

  for (const model of candidates) {
    try {
      const response = await ai.models.generateContent({
        model,
        ...params,
      });
      globalModelCache.__notelensWorkingGenModel = model;
      return response;
    } catch (err) {
      lastError = err;
      if (!isModelUnavailableError(err)) {
        throw err;
      }
    }
  }

  // Final dynamic discovery via ai.models.list() if all hardcoded candidates 404
  const discovered = await discoverFallbackGeminiModel(ai);
  for (const model of discovered) {
    if (candidates.includes(model)) continue;
    try {
      const response = await ai.models.generateContent({
        model,
        ...params,
      });
      globalModelCache.__notelensWorkingGenModel = model;
      return response;
    } catch (err) {
      lastError = err;
      if (!isModelUnavailableError(err)) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("No available Gemini generation model found for this API key.");
}

export function getAiProviderStatus() {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  return {
    hasGemini,
    hasOpenRouter,
    provider: hasGemini ? "gemini" : hasOpenRouter ? "openrouter" : "none",
  } as const;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

async function callOpenRouter(
  model: string,
  messages: Array<{
    role: "system" | "user" | "assistant";
    content: string | Array<Record<string, unknown>>;
  }>,
  jsonMode = false
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Missing API key. Set GEMINI_API_KEY (or OPENROUTER_API_KEY) in .env.local."
    );
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://notelens-ai.vercel.app",
      "X-Title": "NoteLens AI",
    },
    body: JSON.stringify({
      model,
      messages,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter request failed (${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  return data.choices?.[0]?.message?.content?.trim() ?? "";
}

function parseOcrJsonResponse(raw: string): OcrResult {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as Partial<OcrResult>;
    const markdown = (parsed.markdown ?? "").trim();
    const plainText = (parsed.plainText ?? stripMarkdownBasic(markdown)).trim();
    const titleSuggestion = (parsed.titleSuggestion ?? "Scanned Note").trim();
    return {
      titleSuggestion: titleSuggestion || "Scanned Note",
      markdown: markdown || plainText,
      plainText: plainText || markdown,
    };
  } catch {
    return {
      titleSuggestion: "Scanned Note",
      markdown: cleaned,
      plainText: stripMarkdownBasic(cleaned),
    };
  }
}

export function stripMarkdownBasic(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^- \[([ xX])\]\s+/gm, (_, checked) =>
      checked.toLowerCase() === "x" ? "[Done] " : "[ ] "
    )
    .trim();
}

const OCR_SYSTEM_PROMPT = `You are a high-precision OCR and note transcription assistant for students and professionals.
Extract all handwritten text, printed text, lists, checkboxes, equations, tables, and whiteboard diagrams from the provided image.

Guidelines:
- Preserve the original structure: headings, bullet points, numbered lists, task checklists (- [ ] / - [x]), tables, and key definitions.
- Fix obvious OCR ambiguity using context, but NEVER invent content that is not on the page.
- If a word or phrase is truly illegible, mark it as [illegible].
- If there is a simple diagram or flowchart, briefly summarize its nodes/arrows in a concise Markdown bullet list or blockquote.
- Return ONLY valid JSON with these exact keys:
  {
    "titleSuggestion": "A concise 2-6 word title inferred from the note",
    "markdown": "Clean, well-structured Markdown representation of the note",
    "plainText": "Clean editable plain text version of the note without Markdown syntax"
  }`;

export async function extractHandwritingFromImage(params: {
  base64Data: string;
  mimeType: string;
}): Promise<OcrResult> {
  const { base64Data, mimeType } = params;
  const ai = getGeminiClient();

  if (ai) {
    const response = await generateWithGeminiFallback(ai, DEFAULT_VISION_MODEL, {
      contents: [
        {
          role: "user",
          parts: [
            { text: OCR_SYSTEM_PROMPT },
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    });

    return parseOcrJsonResponse(response.text ?? "");
  }

  if (process.env.OPENROUTER_API_KEY?.trim()) {
    const dataUrl = `data:${mimeType};base64,${base64Data}`;
    const raw = await callOpenRouter(
      OPENROUTER_VISION_MODEL,
      [
        { role: "system", content: OCR_SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract the handwritten notes or document content from this image as JSON.",
            },
            {
              type: "image_url",
              image_url: { url: dataUrl },
            },
          ],
        },
      ],
      true
    );
    return parseOcrJsonResponse(raw);
  }

  throw new Error(
    "No AI API key configured. Add GEMINI_API_KEY (or OPENROUTER_API_KEY) to .env.local."
  );
}

export async function extractTextFromScannedPdf(params: {
  base64Data: string;
  mimeType?: string;
}): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      "Scanned PDF fallback requires GEMINI_API_KEY in .env.local."
    );
  }

  const response = await generateWithGeminiFallback(ai, DEFAULT_VISION_MODEL, {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: "Extract all readable text from this PDF accurately in clean reading order. Preserve headings, lists, and paragraphs. Do not add commentary.",
          },
          {
            inlineData: {
              mimeType: params.mimeType || "application/pdf",
              data: params.base64Data,
            },
          },
        ],
      },
    ],
    config: {
      temperature: 0.1,
    },
  });

  return (response.text ?? "").trim();
}

export async function transcribeAudioNote(params: {
  base64Data: string;
  mimeType: string;
}): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      "Audio transcription requires GEMINI_API_KEY in .env.local (or use Chrome/Edge Web Speech API)."
    );
  }

  const response = await generateWithGeminiFallback(ai, DEFAULT_CHAT_MODEL, {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: "Transcribe the spoken audio accurately with proper punctuation and capitalization. Return only the transcribed text with no extra commentary.",
          },
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Data,
            },
          },
        ],
      },
    ],
    config: {
      temperature: 0,
    },
  });

  return (response.text ?? "").trim();
}

export async function embedTexts(texts: string[]): Promise<Array<number[] | null>> {
  const ai = getGeminiClient();
  if (!ai || texts.length === 0) {
    return texts.map(() => null);
  }

  const candidateModels = Array.from(
    new Set(
      [
        globalModelCache.__notelensWorkingEmbedModel,
        DEFAULT_EMBEDDING_MODEL,
        ...FALLBACK_EMBEDDING_MODELS,
      ].filter((m): m is string => Boolean(m))
    )
  );

  for (const model of candidateModels) {
    try {
      const response = await ai.models.embedContent({
        model,
        contents: texts,
        config: {
          outputDimensionality: 768,
        },
      });

      if (response.embeddings && response.embeddings.length === texts.length) {
        globalModelCache.__notelensWorkingEmbedModel = model;
        return response.embeddings.map((item) => item.values ?? null);
      }
    } catch {
      // Try next candidate embedding model or fall back to lexical scoring
    }
  }

  return texts.map(() => null);
}

export async function generateGroundedRagAnswer(params: {
  query: string;
  citations: CitationSnippet[];
  history?: Array<Pick<ChatMessage, "role" | "content">>;
}): Promise<string> {
  const { query, citations, history = [] } = params;

  if (citations.length === 0) {
    return "I don't have any indexed notes or documents yet. Upload or scan a note and index it into your knowledge base first, then ask your question.";
  }

  const contextBlock = citations
    .map(
      (c) =>
        `[${c.index}] (Source: "${c.docTitle}")\n${c.snippet}`
    )
    .join("\n\n---\n\n");

  const recentHistory = history
    .slice(-6)
    .map((msg) => `${msg.role === "user" ? "User" : "Assistant"}: ${msg.content}`)
    .join("\n");

  const systemInstruction = `You are NoteLens AI, a grounded study and productivity assistant.
Answer the user's question STRICTLY using the numbered source snippets provided below.

Rules:
1. Cite your sources inline using bracketed numbers like [1] or [1][2] right after the supported claim.
2. Do NOT use outside knowledge or invent facts not present in the provided snippets.
3. If the provided snippets do not contain enough information to answer, clearly state what is missing from the indexed notes/documents.
4. Keep the response clear, structured, and helpful for studying or reviewing notes (use bullet points when summarizing multiple points).`;

  const userPrompt = `${
    recentHistory ? `Recent conversation:\n${recentHistory}\n\n` : ""
  }Retrieved Source Snippets:\n${contextBlock}\n\nUser Question: ${query}`;

  const ai = getGeminiClient();
  if (ai) {
    const response = await generateWithGeminiFallback(ai, DEFAULT_CHAT_MODEL, {
      contents: userPrompt,
      config: {
        systemInstruction,
        temperature: 0.2,
      },
    });
    return (response.text ?? "").trim();
  }

  if (process.env.OPENROUTER_API_KEY?.trim()) {
    return callOpenRouter(OPENROUTER_CHAT_MODEL, [
      { role: "system", content: systemInstruction },
      { role: "user", content: userPrompt },
    ]);
  }

  throw new Error(
    "No AI API key configured. Add GEMINI_API_KEY (or OPENROUTER_API_KEY) to .env.local."
  );
}
