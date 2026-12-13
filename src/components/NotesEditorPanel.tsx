"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  Eye,
  FileCode2,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
} from "lucide-react";
import { useVoiceInput } from "@/hooks/useVoiceInput";
import type { DocumentItem } from "@/types";

interface NotesEditorPanelProps {
  activeDoc: DocumentItem | null;
  isIndexing: boolean;
  onUpdateDoc: (
    docId: string,
    patch: Partial<Pick<DocumentItem, "title" | "markdown" | "plainText">>
  ) => void;
  onIndexDoc: (doc: DocumentItem) => void;
  onAskAboutDoc: () => void;
}

type EditorViewMode = "preview" | "markdown" | "plaintext";

export function NotesEditorPanel({
  activeDoc,
  isIndexing,
  onUpdateDoc,
  onIndexDoc,
  onAskAboutDoc,
}: NotesEditorPanelProps) {
  const [viewMode, setViewMode] = useState<EditorViewMode>("preview");
  const [copiedType, setCopiedType] = useState<"md" | "txt" | null>(null);

  const voice = useVoiceInput({
    onTranscript: (spokenText) => {
      if (!activeDoc) return;
      const clean = spokenText.trim();
      if (!clean) return;

      const nextMarkdown = activeDoc.markdown.trim()
        ? `${activeDoc.markdown.trim()}\n\n${clean}`
        : clean;
      const nextPlainText = activeDoc.plainText.trim()
        ? `${activeDoc.plainText.trim()}\n\n${clean}`
        : clean;

      onUpdateDoc(activeDoc.id, {
        markdown: nextMarkdown,
        plainText: nextPlainText,
      });
    },
  });

  if (!activeDoc) {
    return (
      <div className="flex h-full min-h-[280px] flex-col items-center justify-center p-6 text-center">
        <FileCode2 className="h-9 w-9 text-slate-300" />
        <h3 className="mt-3 text-sm font-semibold text-slate-800">
          No Active Note Selected
        </h3>
        <p className="mt-1 max-w-xs text-xs text-slate-500">
          Scan a handwritten page, upload a PDF/text file, or start a blank note to view
          extracted Markdown, dictate voice notes, and index for RAG.
        </p>
      </div>
    );
  }

  async function handleCopy(kind: "md" | "txt") {
    if (!activeDoc) return;
    const text = kind === "md" ? activeDoc.markdown : activeDoc.plainText;
    await navigator.clipboard.writeText(text);
    setCopiedType(kind);
    setTimeout(() => setCopiedType(null), 1800);
  }

  function handleDownload(kind: "md" | "txt") {
    if (!activeDoc) return;
    const text = kind === "md" ? activeDoc.markdown : activeDoc.plainText;
    const safeTitle = activeDoc.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "notelens-note";

    const blob = new Blob([text], {
      type: kind === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeTitle}.${kind}`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Title & Index Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
        <input
          type="text"
          value={activeDoc.title}
          onChange={(e) => onUpdateDoc(activeDoc.id, { title: e.target.value })}
          placeholder="Untitled Note"
          className="min-w-[160px] flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-900 hover:border-slate-200 focus:border-indigo-400 focus:bg-slate-50 focus:outline-none"
        />

        <div className="flex items-center gap-2">
          {activeDoc.indexed ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-3 w-3" />
              Indexed ({activeDoc.chunkCount} chunks)
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200">
              Not indexed yet
            </span>
          )}

          <button
            type="button"
            disabled={isIndexing || (!activeDoc.markdown.trim() && !activeDoc.plainText.trim())}
            onClick={() => onIndexDoc(activeDoc)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isIndexing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Database className="h-3.5 w-3.5" />
            )}
            {activeDoc.indexed ? "Re-index" : "Index for RAG"}
          </button>
        </div>
      </div>

      {/* Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3.5 py-2">
        {/* View Mode Switcher */}
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("preview")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              viewMode === "preview"
                ? "bg-indigo-50 text-indigo-700"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Markdown
          </button>
          <button
            type="button"
            onClick={() => setViewMode("markdown")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              viewMode === "markdown"
                ? "bg-indigo-50 text-indigo-700"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit MD
          </button>
          <button
            type="button"
            onClick={() => setViewMode("plaintext")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              viewMode === "plaintext"
                ? "bg-indigo-50 text-indigo-700"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Plain Text
          </button>
        </div>

        {/* Voice-to-Note & Export Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!voice.isSupported || voice.isTranscribing}
            onClick={voice.toggleRecording}
            title="Dictate voice note to append to this document"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
              voice.isRecording
                ? "animate-pulse bg-rose-600 text-white shadow-xs"
                : "border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            } disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {voice.isTranscribing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : voice.isRecording ? (
              <MicOff className="h-3.5 w-3.5" />
            ) : (
              <Mic className="h-3.5 w-3.5 text-rose-500" />
            )}
            {voice.isTranscribing
              ? "Transcribing..."
              : voice.isRecording
              ? "Stop Dictation"
              : "Voice Note"}
          </button>

          <button
            type="button"
            onClick={() => void handleCopy("md")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title="Copy structured Markdown"
          >
            {copiedType === "md" ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            MD
          </button>

          <button
            type="button"
            onClick={() => void handleCopy("txt")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title="Copy plain text"
          >
            {copiedType === "txt" ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            TXT
          </button>

          <button
            type="button"
            onClick={() => handleDownload(viewMode === "plaintext" ? "txt" : "md")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title="Download file"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>

          <button
            type="button"
            onClick={onAskAboutDoc}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Sparkles className="h-3 w-3 text-indigo-300" />
            Ask AI
          </button>
        </div>
      </div>

      {/* Live Voice Status Banner */}
      {(voice.isRecording || voice.error) && (
        <div
          className={`flex items-center justify-between border-b px-4 py-2 text-xs ${
            voice.error
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-indigo-200 bg-indigo-50 text-indigo-800"
          }`}
        >
          <span className="truncate">
            {voice.error
              ? voice.error
              : voice.liveTranscript
              ? `Listening: "${voice.liveTranscript}"`
              : "Listening... speak your note clearly and click Stop Dictation when finished."}
          </span>
          {voice.error && (
            <button
              type="button"
              onClick={voice.clearError}
              className="ml-2 font-semibold underline"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Editor / Preview Body */}
      <div className="flex-1 overflow-auto bg-white">
        {viewMode === "preview" ? (
          <div className="markdown-body p-5">
            {activeDoc.markdown.trim() ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {activeDoc.markdown}
              </ReactMarkdown>
            ) : (
              <p className="text-sm italic text-slate-400">
                No extracted text yet. Switch to &ldquo;Edit MD&rdquo; or &ldquo;Plain Text&rdquo;, or use the{" "}
                <strong>Voice Note</strong> button above to dictate notes.
              </p>
            )}
          </div>
        ) : viewMode === "markdown" ? (
          <textarea
            value={activeDoc.markdown}
            onChange={(e) =>
              onUpdateDoc(activeDoc.id, {
                markdown: e.target.value,
                plainText: e.target.value,
              })
            }
            placeholder="Write or edit Markdown notes here..."
            className="h-full w-full resize-none border-0 p-5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
          />
        ) : (
          <textarea
            value={activeDoc.plainText}
            onChange={(e) =>
              onUpdateDoc(activeDoc.id, {
                plainText: e.target.value,
                markdown: e.target.value,
              })
            }
            placeholder="Write or edit plain text notes here..."
            className="h-full w-full resize-none border-0 p-5 font-sans text-sm leading-relaxed text-slate-800 focus:outline-none"
          />
        )}
      </div>
    </div>
  );
}
