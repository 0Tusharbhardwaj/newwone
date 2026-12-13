"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Columns2,
  Database,
  FileText,
  Layers,
  MessageSquare,
  ScanText,
  Trash2,
} from "lucide-react";
import { CameraModal } from "@/components/CameraModal";
import { DocumentPreviewPane } from "@/components/DocumentPreviewPane";
import { NotesEditorPanel } from "@/components/NotesEditorPanel";
import { RagChatPanel } from "@/components/RagChatPanel";
import { parseDocumentInBrowser } from "@/lib/client-doc-parser";
import { chunkText, retrieveRelevantChunks } from "@/lib/rag";
import { clearWorkspace, loadWorkspace, saveWorkspace } from "@/lib/storage";
import type {
  ChatMessage,
  CitationSnippet,
  DocumentItem,
  HighlightTarget,
  OcrResult,
  TextChunk,
} from "@/types";

type RightPaneMode = "notes" | "chat" | "both";

interface ProviderHealth {
  provider: "gemini" | "openrouter" | "none";
  hasGemini: boolean;
  hasOpenRouter: boolean;
}

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

const MAX_DOC_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB (parsed locally in browser)
const INDEX_CHUNK_BATCH_SIZE = 40;

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

function compressImageDataUrl(
  dataUrl: string,
  maxDimension = 2000,
  maxChars = 3_200_000
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const targetWidth = Math.max(1, Math.round(img.width * scale));
      const targetHeight = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      let compressed = canvas.toDataURL("image/jpeg", 0.85);
      if (compressed.length > maxChars) {
        compressed = canvas.toDataURL("image/jpeg", 0.72);
      }
      resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export function NoteLensWorkspace() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [chunks, setChunks] = useState<TextChunk[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [rightMode, setRightMode] = useState<RightPaneMode>("notes");
  const [highlightTarget, setHighlightTarget] = useState<HighlightTarget | null>(null);

  const [isHydrated, setIsHydrated] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isProcessingOcr, setIsProcessingOcr] = useState(false);
  const [isProcessingDoc, setIsProcessingDoc] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [isQuerying, setIsQuerying] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [providerHealth, setProviderHealth] = useState<ProviderHealth | null>(null);

  useEffect(() => {
    async function init() {
      const [snapshot, healthRes] = await Promise.all([
        loadWorkspace(),
        fetch("/api/health").catch(() => null),
      ]);

      setDocuments(snapshot.documents);
      setChunks(snapshot.chunks);
      setMessages(snapshot.messages);
      if (snapshot.documents.length > 0) {
        setActiveDocId(snapshot.documents[0].id);
      }

      if (healthRes && healthRes.ok) {
        const healthData = (await healthRes.json()) as ProviderHealth;
        setProviderHealth(healthData);
      }

      setIsHydrated(true);
    }

    void init();
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    void saveWorkspace({ documents, chunks, messages });
  }, [documents, chunks, messages, isHydrated]);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? null,
    [documents, activeDocId]
  );

  const indexedStats = useMemo(() => {
    const indexedDocs = documents.filter((d) => d.indexed).length;
    return {
      indexedDocs,
      totalChunks: chunks.length,
    };
  }, [documents, chunks]);

  const indexDocumentText = useCallback(
    async (docId: string, docTitle: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;

      setIsIndexing(true);
      setBannerError(null);
      try {
        const allChunks = chunkText(clean, docId, docTitle);
        const embeddedChunks: TextChunk[] = [];

        for (let i = 0; i < allChunks.length; i += INDEX_CHUNK_BATCH_SIZE) {
          const batch = allChunks.slice(i, i + INDEX_CHUNK_BATCH_SIZE);
          const res = await fetch("/api/rag/index", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              docId,
              docTitle,
              chunks: batch,
              append: i > 0,
            }),
          });

          const data = (await res.json()) as {
            chunks?: TextChunk[];
            error?: string;
          };

          if (!res.ok) {
            throw new Error(data.error || "Failed to index note.");
          }

          embeddedChunks.push(...(data.chunks ?? batch));
        }

        setChunks((prev) => [...prev.filter((c) => c.docId !== docId), ...embeddedChunks]);
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === docId
              ? { ...d, indexed: true, chunkCount: embeddedChunks.length }
              : d
          )
        );
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : "Failed to index document.");
      } finally {
        setIsIndexing(false);
      }
    },
    []
  );

  const processImageForOcr = useCallback(
    async (imageDataUrl: string, fileName?: string, existingDocId?: string) => {
      setIsProcessingOcr(true);
      setBannerError(null);

      try {
        const preparedDataUrl = await compressImageDataUrl(imageDataUrl);
        const res = await fetch("/api/ocr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageDataUrl: preparedDataUrl }),
        });

        const data = (await res.json()) as OcrResult & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Handwriting OCR failed.");
        }

        const now = Date.now();
        const docId = existingDocId ?? createId("scan");
        const title = data.titleSuggestion || fileName || "Scanned Handwritten Note";
        const markdown = data.markdown || "";
        const plainText = data.plainText || markdown;

        if (existingDocId) {
          setDocuments((prev) =>
            prev.map((d) =>
              d.id === existingDocId
                ? {
                    ...d,
                    title,
                    markdown,
                    plainText,
                    wordCount: countWords(plainText),
                    updatedAt: now,
                    indexed: false,
                  }
                : d
            )
          );
        } else {
          const newDoc: DocumentItem = {
            id: docId,
            title,
            kind: "scan",
            mimeType: "image/jpeg",
            createdAt: now,
            updatedAt: now,
            imageDataUrl: preparedDataUrl,
            fileName: fileName || "camera-capture.jpg",
            markdown,
            plainText,
            indexed: false,
            chunkCount: 0,
            wordCount: countWords(plainText),
          };
          setDocuments((prev) => [newDoc, ...prev]);
          setActiveDocId(docId);
        }

        if (rightMode === "chat") {
          setRightMode("notes");
        }

        if (plainText.trim()) {
          await indexDocumentText(docId, title, plainText);
        }
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : "Failed to scan note.");
      } finally {
        setIsProcessingOcr(false);
      }
    },
    [indexDocumentText, rightMode]
  );

  const handleUploadImageFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
      for (const file of list) {
        const dataUrl = await fileToDataUrl(file);
        await processImageForOcr(dataUrl, file.name);
      }
    },
    [processImageForOcr]
  );

  const handleUploadDocumentFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      setIsProcessingDoc(true);
      setBannerError(null);

      try {
        for (const file of list) {
          if (file.size > MAX_DOC_UPLOAD_BYTES) {
            throw new Error(
              `"${file.name}" exceeds the 50 MB browser processing limit.`
            );
          }

          let parsed: {
            title?: string;
            text?: string;
            pageCount?: number;
            wordCount?: number;
          };

          try {
            parsed = await parseDocumentInBrowser(file);
          } catch (browserErr) {
            if (file.size <= 4 * 1024 * 1024) {
              const formData = new FormData();
              formData.append("file", file);
              const res = await fetch("/api/parse-document", {
                method: "POST",
                body: formData,
              });
              const data = (await res.json()) as {
                title?: string;
                text?: string;
                pageCount?: number;
                wordCount?: number;
                error?: string;
              };
              if (!res.ok) {
                throw new Error(data.error || `Failed to parse ${file.name}`);
              }
              parsed = data;
            } else {
              throw browserErr;
            }
          }

          const now = Date.now();
          const docId = createId("doc");
          const text = parsed.text ?? "";
          if (!text.trim()) {
            throw new Error(
              `Could not extract readable text from "${file.name}".`
            );
          }
          const title = parsed.title || file.name;

          const newDoc: DocumentItem = {
            id: docId,
            title,
            kind: "document",
            mimeType: file.type || "text/plain",
            createdAt: now,
            updatedAt: now,
            fileName: file.name,
            pageCount: parsed.pageCount,
            markdown: text,
            plainText: text,
            indexed: false,
            chunkCount: 0,
            wordCount: parsed.wordCount ?? countWords(text),
          };

          setDocuments((prev) => [newDoc, ...prev]);
          setActiveDocId(docId);

          await indexDocumentText(docId, title, text);
        }
      } catch (err) {
        setBannerError(
          err instanceof Error ? err.message : "Failed to process uploaded document."
        );
      } finally {
        setIsProcessingDoc(false);
      }
    },
    [indexDocumentText]
  );

  function handleCreateBlankNote() {
    const now = Date.now();
    const newDoc: DocumentItem = {
      id: createId("note"),
      title: `Quick Note ${documents.length + 1}`,
      kind: "note",
      mimeType: "text/markdown",
      createdAt: now,
      updatedAt: now,
      markdown: "",
      plainText: "",
      indexed: false,
      chunkCount: 0,
      wordCount: 0,
    };
    setDocuments((prev) => [newDoc, ...prev]);
    setActiveDocId(newDoc.id);
    if (rightMode === "chat") setRightMode("notes");
  }

  function handleUpdateDoc(
    docId: string,
    patch: Partial<Pick<DocumentItem, "title" | "markdown" | "plainText">>
  ) {
    setDocuments((prev) =>
      prev.map((d) => {
        if (d.id !== docId) return d;
        const nextText = patch.plainText ?? patch.markdown ?? d.plainText;
        return {
          ...d,
          ...patch,
          wordCount: countWords(nextText),
          updatedAt: Date.now(),
          indexed:
            patch.markdown !== undefined || patch.plainText !== undefined
              ? false
              : d.indexed,
        };
      })
    );
  }

  function handleDeleteDoc(docId: string) {
    setDocuments((prev) => {
      const remaining = prev.filter((d) => d.id !== docId);
      if (activeDocId === docId) {
        setActiveDocId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
    setChunks((prev) => prev.filter((c) => c.docId !== docId));
    if (highlightTarget?.docId === docId) {
      setHighlightTarget(null);
    }
    void fetch(`/api/rag/index?docId=${encodeURIComponent(docId)}`, {
      method: "DELETE",
    }).catch(() => null);
  }

  async function handleSendQuery(
    query: string,
    scope: "all" | "active",
    isVoice = false
  ) {
    const userMessage: ChatMessage = {
      id: createId("msg"),
      role: "user",
      content: query,
      createdAt: Date.now(),
      isVoice,
    };

    const nextHistory = [...messages, userMessage].slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMessage]);
    setIsQuerying(true);
    setBannerError(null);

    try {
      const scopedChunks =
        scope === "active" && activeDoc
          ? chunks.filter((c) => c.docId === activeDoc.id)
          : chunks;

      if (scopedChunks.length === 0) {
        setMessages((prev) => [
          ...prev,
          {
            id: createId("msg"),
            role: "assistant",
            content:
              "No indexed notes or documents were found for this scope. Index a note or document first.",
            createdAt: Date.now(),
          },
        ]);
        return;
      }

      const hasVectors = scopedChunks.some(
        (c) => Array.isArray(c.embedding) && c.embedding.length > 0
      );

      let queryEmbedding: number[] | null = null;
      if (hasVectors) {
        const embedRes = await fetch("/api/rag/embed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: query }),
        });
        if (embedRes.ok) {
          const embedData = (await embedRes.json()) as { embedding?: number[] | null };
          queryEmbedding = embedData.embedding ?? null;
        }
      }

      const localCitations = retrieveRelevantChunks(
        query,
        scopedChunks,
        queryEmbedding,
        5
      );

      const res = await fetch("/api/rag/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          citations: localCitations,
          history: nextHistory,
        }),
      });

      const data = (await res.json()) as {
        answer?: string;
        citations?: CitationSnippet[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "RAG query failed.");
      }

      const assistantMessage: ChatMessage = {
        id: createId("msg"),
        role: "assistant",
        content: data.answer || "No answer returned.",
        citations: data.citations ?? [],
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, assistantMessage]);

      // Automatically highlight the top source snippet if it has strong overlap
      const topCitation = data.citations?.[0];
      if (topCitation && topCitation.score > 0.1) {
        setHighlightTarget({
          docId: topCitation.docId,
          snippet: topCitation.snippet,
          startChar: topCitation.startChar,
          endChar: topCitation.endChar,
          matchedTerms: topCitation.matchedTerms,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to query notes.";
      setBannerError(msg);
      setMessages((prev) => [
        ...prev,
        {
          id: createId("msg"),
          role: "assistant",
          content: `Error: ${msg}`,
          createdAt: Date.now(),
        },
      ]);
    } finally {
      setIsQuerying(false);
    }
  }

  function handleSelectCitation(citation: CitationSnippet) {
    setActiveDocId(citation.docId);
    setHighlightTarget({
      docId: citation.docId,
      snippet: citation.snippet,
      startChar: citation.startChar,
      endChar: citation.endChar,
      matchedTerms: citation.matchedTerms,
    });
  }

  async function handleClearWorkspace() {
    if (!window.confirm("Clear all scanned notes, documents, and chat history?")) {
      return;
    }
    setDocuments([]);
    setChunks([]);
    setMessages([]);
    setActiveDocId(null);
    setHighlightTarget(null);
    await clearWorkspace();
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-100/70 lg:h-dvh lg:overflow-hidden">
      {/* Top Application Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <ScanText className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                NoteLens AI
              </h1>
              <span className="hidden rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700 sm:inline-block">
                OCR · RAG · Voice
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Scan handwritten notes, index documents, and query with grounded AI
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Knowledge Base Counter */}
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">
            <Database className="h-3.5 w-3.5 text-indigo-600" />
            <span>
              <strong className="text-slate-900">{indexedStats.indexedDocs}</strong> indexed ·{" "}
              <strong className="text-slate-900">{indexedStats.totalChunks}</strong> chunks
            </span>
          </div>

          {/* API Provider Status Badge */}
          {providerHealth && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
                providerHealth.provider === "none"
                  ? "border border-amber-200 bg-amber-50 text-amber-800"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  providerHealth.provider === "none" ? "bg-amber-500" : "bg-emerald-500"
                }`}
              />
              {providerHealth.provider === "gemini"
                ? "Gemini Ready"
                : providerHealth.provider === "openrouter"
                ? "OpenRouter Ready"
                : "API Key Needed"}
            </div>
          )}

          {documents.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearWorkspace()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              title="Clear workspace"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </header>

      {/* Setup / Error Alert Banner */}
      {(providerHealth?.provider === "none" || bannerError) && (
        <div
          className={`flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
            bannerError
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              {bannerError || (
                <>
                  Add <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">GEMINI_API_KEY</code>{" "}
                  (or <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">OPENROUTER_API_KEY</code>)
                  to <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">.env.local</code> and
                  restart the server to enable multimodal OCR &amp; RAG answers.
                </>
              )}
            </span>
          </div>
          {bannerError && (
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="shrink-0 font-semibold underline"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Main Split-View Workspace */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-12">
        {/* Left Pane: Image & Document Preview */}
        <div className="min-h-[340px] lg:col-span-6 lg:min-h-0">
          <DocumentPreviewPane
            documents={documents}
            activeDoc={activeDoc}
            highlightTarget={highlightTarget}
            isProcessingOcr={isProcessingOcr}
            isProcessingDoc={isProcessingDoc}
            onSelectDoc={(id) => {
              setActiveDocId(id);
              if (highlightTarget?.docId !== id) setHighlightTarget(null);
            }}
            onDeleteDoc={handleDeleteDoc}
            onUploadImageFiles={handleUploadImageFiles}
            onUploadDocumentFiles={handleUploadDocumentFiles}
            onOpenCamera={() => setIsCameraOpen(true)}
            onCreateBlankNote={handleCreateBlankNote}
            onRescanOcr={(doc) => {
              if (doc.imageDataUrl) {
                void processImageForOcr(doc.imageDataUrl, doc.fileName, doc.id);
              }
            }}
          />
        </div>

        {/* Right Pane: Extracted Text & AI RAG Chat */}
        <section className="flex min-h-[380px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-6 lg:min-h-0">
          {/* Right Pane Navigation Tabs */}
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50/70 px-3.5 py-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setRightMode("notes")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  rightMode === "notes"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Extracted Text
              </button>
              <button
                type="button"
                onClick={() => setRightMode("chat")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  rightMode === "chat"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                AI RAG Chat
                {messages.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                      rightMode === "chat"
                        ? "bg-indigo-500 text-white"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {messages.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setRightMode("both")}
                className={`hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:inline-flex ${
                  rightMode === "both"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                title="Show Extracted Text and AI RAG Chat together"
              >
                <Columns2 className="h-3.5 w-3.5" />
                Both
              </button>
            </div>

            <div className="hidden items-center gap-1 text-[11px] text-slate-400 md:flex">
              <Layers className="h-3.5 w-3.5" />
              <span>{documents.length} item(s)</span>
            </div>
          </div>

          {/* Right Pane Content */}
          {rightMode === "notes" && (
            <div className="min-h-0 flex-1">
              <NotesEditorPanel
                activeDoc={activeDoc}
                isIndexing={isIndexing}
                onUpdateDoc={handleUpdateDoc}
                onIndexDoc={(doc) =>
                  void indexDocumentText(
                    doc.id,
                    doc.title,
                    doc.plainText || doc.markdown
                  )
                }
                onAskAboutDoc={() => setRightMode("chat")}
              />
            </div>
          )}

          {rightMode === "chat" && (
            <div className="min-h-0 flex-1">
              <RagChatPanel
                documents={documents}
                activeDoc={activeDoc}
                messages={messages}
                isQuerying={isQuerying}
                onSendQuery={(q, s, v) => void handleSendQuery(q, s, v)}
                onClearChat={() => {
                  setMessages([]);
                  setHighlightTarget(null);
                }}
                onSelectCitation={handleSelectCitation}
              />
            </div>
          )}

          {rightMode === "both" && (
            <div className="grid min-h-0 flex-1 grid-rows-2 divide-y divide-slate-200">
              <div className="min-h-0 overflow-hidden">
                <NotesEditorPanel
                  activeDoc={activeDoc}
                  isIndexing={isIndexing}
                  onUpdateDoc={handleUpdateDoc}
                  onIndexDoc={(doc) =>
                    void indexDocumentText(
                      doc.id,
                      doc.title,
                      doc.plainText || doc.markdown
                    )
                  }
                  onAskAboutDoc={() => setRightMode("chat")}
                />
              </div>
              <div className="min-h-0 overflow-hidden">
                <RagChatPanel
                  documents={documents}
                  activeDoc={activeDoc}
                  messages={messages}
                  isQuerying={isQuerying}
                  onSendQuery={(q, s, v) => void handleSendQuery(q, s, v)}
                  onClearChat={() => {
                    setMessages([]);
                    setHighlightTarget(null);
                  }}
                  onSelectCitation={handleSelectCitation}
                />
              </div>
            </div>
          )}
        </section>
      </main>

      <CameraModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={(dataUrl) => void processImageForOcr(dataUrl, "camera-note.jpg")}
      />
    </div>
  );
}
