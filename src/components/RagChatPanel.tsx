"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BookOpen,
  FileSearch,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useVoiceInput } from "@/hooks/useVoiceInput";
import type { ChatMessage, CitationSnippet, DocumentItem } from "@/types";

interface RagChatPanelProps {
  documents: DocumentItem[];
  activeDoc: DocumentItem | null;
  messages: ChatMessage[];
  isQuerying: boolean;
  onSendQuery: (query: string, scope: "all" | "active", isVoice?: boolean) => void;
  onClearChat: () => void;
  onSelectCitation: (citation: CitationSnippet) => void;
}

const SUGGESTED_PROMPTS = [
  "Summarize the key points from my notes",
  "List all action items, tasks, or deadlines mentioned",
  "Explain the main concepts in simple bullet points",
];

function highlightTermsInSnippet(snippet: string, terms: string[]) {
  if (!terms || terms.length === 0) return snippet;

  const escaped = terms
    .filter((t) => t.length > 1)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (escaped.length === 0) return snippet;

  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = snippet.split(regex);

  return parts.map((part, idx) => {
    const isMatch = terms.some((t) => t.toLowerCase() === part.toLowerCase());
    if (isMatch) {
      return (
        <mark
          key={idx}
          className="rounded bg-amber-200/85 px-0.5 font-medium text-slate-900"
        >
          {part}
        </mark>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function RagChatPanel({
  documents,
  activeDoc,
  messages,
  isQuerying,
  onSendQuery,
  onClearChat,
  onSelectCitation,
}: RagChatPanelProps) {
  const [input, setInput] = useState("");
  const [scope, setScope] = useState<"all" | "active">("all");
  const [autoSendVoice, setAutoSendVoice] = useState(true);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const indexedDocs = documents.filter((d) => d.indexed);

  const voice = useVoiceInput({
    onTranscript: (spokenText) => {
      const cleaned = spokenText.trim();
      if (!cleaned) return;
      if (autoSendVoice && indexedDocs.length > 0 && !isQuerying) {
        onSendQuery(cleaned, scope, true);
      } else {
        setInput((prev) => (prev ? `${prev.trim()} ${cleaned}` : cleaned));
      }
    },
  });

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isQuerying]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isQuerying) return;
    setInput("");
    onSendQuery(trimmed, scope, false);
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50/40">
      {/* RAG Scope & Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                scope === "all"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Indexed ({indexedDocs.length})
            </button>
            <button
              type="button"
              disabled={!activeDoc}
              onClick={() => setScope("active")}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors disabled:opacity-40 ${
                scope === "active"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Current Note
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-500">
            <input
              type="checkbox"
              checked={autoSendVoice}
              onChange={(e) => setAutoSendVoice(e.target.checked)}
              className="rounded border-slate-300 accent-indigo-600"
            />
            Auto-send voice
          </label>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Chat Messages Feed */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <BookOpen className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              Chat with Your Indexed Notes &amp; Documents
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
              {indexedDocs.length > 0
                ? "Ask a question by typing or using the microphone. Answers are grounded strictly in your notes with clickable source snippets."
                : "Index at least one scanned note or uploaded PDF/text document first, then ask questions grounded in your material."}
            </p>

            {indexedDocs.length > 0 && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onSendQuery(prompt, scope, false)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:border-indigo-300 hover:text-indigo-700"
                  >
                    <Sparkles className="h-3 w-3 text-indigo-500" />
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-800 shadow-2xs"
                }`}
              >
                {msg.role === "user" ? (
                  <div className="flex items-center gap-2">
                    {msg.isVoice && (
                      <Mic className="h-3.5 w-3.5 shrink-0 text-indigo-200" />
                    )}
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  </div>
                ) : (
                  <div className="markdown-body">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                )}
              </div>

              {/* Grounded Source Snippets */}
              {msg.role === "assistant" &&
                msg.citations &&
                msg.citations.length > 0 && (
                  <div className="mt-2 w-full max-w-[95%] space-y-1.5">
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <FileSearch className="h-3 w-3 text-indigo-500" />
                      Highlighted Source Snippets
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-1">
                      {msg.citations.map((citation) => (
                        <button
                          key={citation.chunkId}
                          type="button"
                          onClick={() => onSelectCitation(citation)}
                          className="group rounded-xl border border-slate-200 bg-white p-2.5 text-left transition-all hover:border-indigo-300 hover:bg-indigo-50/30"
                        >
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                              <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-indigo-100 text-[10px] font-bold text-indigo-700">
                                {citation.index}
                              </span>
                              <span className="truncate">{citation.docTitle}</span>
                            </span>
                            <span className="shrink-0 text-[10px] font-medium text-slate-400 group-hover:text-indigo-600">
                              Click to highlight in preview
                            </span>
                          </div>
                          <p className="line-clamp-3 text-xs leading-relaxed text-slate-600">
                            {highlightTermsInSnippet(
                              citation.snippet,
                              citation.matchedTerms
                            )}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          ))
        )}

        {isQuerying && (
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-2xs">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            Searching indexed chunks and synthesizing grounded answer...
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Live Voice Banner */}
      {(voice.isRecording || voice.error) && (
        <div
          className={`flex items-center justify-between border-t px-4 py-1.5 text-xs ${
            voice.error
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-indigo-200 bg-indigo-50 text-indigo-800"
          }`}
        >
          <span className="truncate">
            {voice.error
              ? voice.error
              : voice.liveTranscript
              ? `Voice query: "${voice.liveTranscript}"`
              : "Listening for your question... click the mic again to finish."}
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

      {/* Query Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-slate-200 bg-white p-3"
      >
        <div className="flex items-end gap-2">
          <button
            type="button"
            disabled={!voice.isSupported || voice.isTranscribing}
            onClick={voice.toggleRecording}
            title="Ask a question using your voice"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all ${
              voice.isRecording
                ? "animate-pulse bg-rose-600 text-white shadow-sm"
                : "border border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            } disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {voice.isTranscribing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : voice.isRecording ? (
              <MicOff className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>

          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder={
              indexedDocs.length > 0
                ? "Ask anything grounded in your notes..."
                : "Index a note or document first to ask questions..."
            }
            className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim() || isQuerying || indexedDocs.length === 0}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            Ask
          </button>
        </div>
      </form>
    </div>
  );
}
