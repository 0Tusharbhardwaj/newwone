"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  FileText,
  ImagePlus,
  Loader2,
  Plus,
  RotateCw,
  ScanText,
  StickyNote,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { DocumentItem, HighlightTarget } from "@/types";

interface DocumentPreviewPaneProps {
  documents: DocumentItem[];
  activeDoc: DocumentItem | null;
  highlightTarget: HighlightTarget | null;
  isProcessingOcr: boolean;
  isProcessingDoc: boolean;
  onSelectDoc: (id: string) => void;
  onDeleteDoc: (id: string) => void;
  onUploadImageFiles: (files: FileList | File[]) => void;
  onUploadDocumentFiles: (files: FileList | File[]) => void;
  onOpenCamera: () => void;
  onCreateBlankNote: () => void;
  onRescanOcr: (doc: DocumentItem) => void;
}

export function DocumentPreviewPane({
  documents,
  activeDoc,
  highlightTarget,
  isProcessingOcr,
  isProcessingDoc,
  onSelectDoc,
  onDeleteDoc,
  onUploadImageFiles,
  onUploadDocumentFiles,
  onOpenCamera,
  onCreateBlankNote,
  onRescanOcr,
}: DocumentPreviewPaneProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const highlightRef = useRef<HTMLElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
  }, [activeDoc?.id]);

  useEffect(() => {
    if (highlightTarget && highlightTarget.docId === activeDoc?.id && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightTarget, activeDoc?.id]);

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const images = files.filter((f) => f.type.startsWith("image/"));
    const docs = files.filter(
      (f) =>
        f.type === "application/pdf" ||
        f.type.startsWith("text/") ||
        /\.(pdf|txt|md|markdown)$/i.test(f.name)
    );

    if (images.length > 0) onUploadImageFiles(images);
    if (docs.length > 0) onUploadDocumentFiles(docs);
  }

  function renderHighlightedDocumentText(doc: DocumentItem) {
    const text = doc.plainText || doc.markdown;
    if (!text.trim()) {
      return (
        <p className="text-sm italic text-slate-400">
          This note is empty. Type or dictate with the microphone on the right to add content.
        </p>
      );
    }

    if (!highlightTarget || highlightTarget.docId !== doc.id) {
      return (
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">
          {text}
        </pre>
      );
    }

    // Locate snippet safely inside the current document text
    const snippet = highlightTarget.snippet.trim();
    const matchIndex = snippet ? text.indexOf(snippet) : -1;

    let start = -1;
    let end = -1;

    if (matchIndex >= 0) {
      start = matchIndex;
      end = matchIndex + snippet.length;
    } else if (
      highlightTarget.startChar >= 0 &&
      highlightTarget.endChar <= text.length &&
      highlightTarget.endChar > highlightTarget.startChar
    ) {
      start = highlightTarget.startChar;
      end = highlightTarget.endChar;
    }

    if (start < 0 || end <= start) {
      return (
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">
          {text}
        </pre>
      );
    }

    const before = text.slice(0, start);
    const matched = text.slice(start, end);
    const after = text.slice(end);

    return (
      <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">
        {before}
        <mark
          ref={(el) => {
            highlightRef.current = el;
          }}
          className="rounded bg-amber-200/80 px-1 py-0.5 text-slate-900 ring-2 ring-amber-400/70"
        >
          {matched}
        </mark>
        {after}
      </pre>
    );
  }

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`relative flex h-full flex-col overflow-hidden rounded-2xl border bg-white shadow-xs transition-colors ${
        isDragging ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200"
      }`}
    >
      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onUploadImageFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onUploadDocumentFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Pane Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Source Preview
          </span>
          {(isProcessingOcr || isProcessingDoc) && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
              <Loader2 className="h-3 w-3 animate-spin" />
              {isProcessingOcr ? "Scanning OCR..." : "Parsing Doc..."}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
          >
            <ImagePlus className="h-3.5 w-3.5 text-indigo-600" />
            Scan Image
          </button>
          <button
            type="button"
            onClick={onOpenCamera}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
          >
            <Camera className="h-3.5 w-3.5 text-indigo-600" />
            Camera
          </button>
          <button
            type="button"
            onClick={() => docInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
          >
            <Upload className="h-3.5 w-3.5 text-indigo-600" />
            PDF / Text
          </button>
          <button
            type="button"
            onClick={onCreateBlankNote}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            title="Start a blank note or voice memo"
          >
            <Plus className="h-3.5 w-3.5" />
            Note
          </button>
        </div>
      </div>

      {/* Document / Scan Switcher Strip */}
      {documents.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2">
          {documents.map((doc) => {
            const isActive = doc.id === activeDoc?.id;
            const Icon =
              doc.kind === "scan"
                ? ScanText
                : doc.kind === "document"
                ? FileText
                : StickyNote;
            return (
              <div
                key={doc.id}
                className={`group flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-all ${
                  isActive
                    ? "border-indigo-300 bg-indigo-50/80 text-indigo-900 shadow-2xs"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectDoc(doc.id)}
                  className="flex items-center gap-1.5 text-left"
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? "text-indigo-600" : "text-slate-400"
                    }`}
                  />
                  <span className="max-w-[140px] truncate font-medium">{doc.title}</span>
                  {doc.indexed && (
                    <CheckCircle2
                      className="h-3 w-3 shrink-0 text-emerald-600"
                      aria-label="Indexed in RAG"
                    />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteDoc(doc.id)}
                  className="ml-0.5 rounded p-0.5 text-slate-400 opacity-70 hover:bg-rose-100 hover:text-rose-600 group-hover:opacity-100"
                  title="Remove item"
                  aria-label={`Remove ${doc.title}`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Main Preview Content */}
      <div className="relative flex-1 overflow-auto bg-slate-50/40">
        {!activeDoc ? (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center p-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <ScanText className="h-7 w-7" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              Scan Notes or Upload Documents
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
              Drop a photo of handwritten notes or whiteboards to extract structured Markdown,
              or upload PDF, TXT, and MD files (up to 4 MB) to query with grounded AI RAG.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <ImagePlus className="h-4 w-4" />
                Upload Handwritten Note
              </button>
              <button
                type="button"
                onClick={onOpenCamera}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Camera className="h-4 w-4 text-indigo-600" />
                Use Camera
              </button>
              <button
                type="button"
                onClick={() => docInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-4 w-4 text-indigo-600" />
                Upload PDF / TXT / MD
              </button>
            </div>
          </div>
        ) : activeDoc.imageDataUrl ? (
          <div className="flex h-full flex-col">
            {/* Image controls bar */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3.5 py-2">
              <span className="truncate text-xs text-slate-500">
                {activeDoc.fileName || "Handwritten Note Image"}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="rounded-md p-1 text-slate-600 hover:bg-slate-100"
                  title="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="rounded-md p-1 text-slate-600 hover:bg-slate-100"
                  title="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="rounded-md p-1 text-slate-600 hover:bg-slate-100"
                  title="Rotate 90°"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={isProcessingOcr}
                  onClick={() => onRescanOcr(activeDoc)}
                  className="ml-1 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <ScanText className="h-3 w-3 text-indigo-600" />
                  Re-scan
                </button>
              </div>
            </div>

            {/* Image viewport */}
            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-100/70 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeDoc.imageDataUrl}
                alt={activeDoc.title}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transformOrigin: "center center",
                }}
                className="max-h-full max-w-full rounded-lg border border-slate-200 bg-white object-contain shadow-sm transition-transform duration-150"
              />
            </div>

            {highlightTarget && highlightTarget.docId === activeDoc.id && (
              <div className="border-t border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950">
                <div className="mb-0.5 font-semibold text-amber-800">
                  Matched OCR Snippet:
                </div>
                <p className="line-clamp-3 leading-relaxed">{highlightTarget.snippet}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <FileText className="h-3.5 w-3.5 text-indigo-600" />
                <span className="font-medium text-slate-700">
                  {activeDoc.fileName || activeDoc.title}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                {activeDoc.pageCount ? <span>{activeDoc.pageCount} page(s)</span> : null}
                <span>{activeDoc.wordCount} words</span>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-white p-5">
              {renderHighlightedDocumentText(activeDoc)}
            </div>
          </div>
        )}

        {/* Drag overlay */}
        {isDragging && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-indigo-50/85 backdrop-blur-xs">
            <div className="rounded-2xl border-2 border-dashed border-indigo-400 bg-white px-8 py-6 text-center shadow-lg">
              <Upload className="mx-auto h-7 w-7 text-indigo-600" />
              <p className="mt-2 text-sm font-semibold text-indigo-900">
                Drop images, PDFs, or text notes
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
