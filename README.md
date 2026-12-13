# NoteLens AI

A clean, general-purpose AI study and productivity web app built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and the **Gemini API** (with optional OpenRouter fallback). Scan handwritten notes or whiteboards into structured Markdown, index documents into a lightweight in-memory RAG pipeline, and dictate notes or ask questions hands-free.

---

## Core Features

- **Handwritten Notes OCR Scanner**
  - Upload images (PNG, JPG, WebP) via drag-and-drop, file picker, or live webcam/camera capture.
  - Multimodal vision extraction converts handwritten notes, lists, checklists, tables, and whiteboard sketches into clean **structured Markdown** and **editable plain text**.
  - One-click **Copy MD**, **Copy TXT**, and **Export `.md` / `.txt`**, plus interactive image zoom & rotation controls.

- **Document & Note RAG (Chat with Your Notes)**
  - Index scanned OCR notes, blank voice notes, or uploaded `.pdf`, `.txt`, and `.md` files into an in-memory vector store (`IndexedDB` persistence on the client for reloads + stateless-safe chunk payload recovery on serverless deployments).
  - Ask questions across **All Indexed Notes** or scoped to the **Current Note**.
  - Answers are strictly grounded in your uploaded content with inline `[1]`, `[2]` citations and **clickable highlighted source snippets** that jump straight to the matching passage in the preview pane.

- **Voice-to-Note & Voice Query**
  - **Voice Note Dictation**: Append spoken thoughts directly to the active note/document inside the editor.
  - **Hands-Free Voice Query**: Ask questions in the RAG chat using your microphone (with optional auto-submit).
  - Uses the browser's **Web Speech API** for instant live dictation and automatically falls back to **MediaRecorder + Gemini Audio (`/api/transcribe`)** in browsers without Web Speech support.

---

## How the Pipeline Works

### 1. OCR Pipeline (`/api/ocr`)
1. The user uploads or captures an image of handwritten notes or a whiteboard.
2. `/api/ocr` sends the image to Gemini (`gemini-3.5-flash-lite`, with automatic model fallback) with structured JSON output (`responseMimeType: "application/json"`).
3. The model returns `{ titleSuggestion, markdown, plainText }`, preserving headings, checklists, tables, and concise diagram summaries without inventing content.
4. Extracted text is immediately displayed in the right-hand editor and automatically indexed for RAG.

### 2. Document Parsing & RAG Pipeline (`/api/parse-document`, `/api/rag/index`, `/api/rag/query`)
1. **Parsing**: Uploaded `.pdf` files are parsed server-side with `unpdf` (serverless PDF.js build). If a PDF is image-only/scanned and yields minimal text, NoteLens AI falls back to Gemini Vision PDF OCR automatically. `.txt` and `.md` files are read directly as UTF-8.
2. **Chunking & Embeddings**: `chunkText()` in `src/lib/rag.ts` splits text along paragraph/sentence boundaries (~750 chars with 120-char overlap and exact character offsets). `/api/rag/index` generates vector embeddings with Gemini (`gemini-embedding-2` with automatic fallback to `gemini-embedding-001`) and stores chunks in the server vector store while returning them to the client (`IndexedDB`).
3. **Hybrid Retrieval & Grounded Generation**: `/api/rag/query` embeds the user query and scores candidate chunks using hybrid similarity (`0.72 * cosineSimilarity + 0.28 * lexicalOverlapScore`, with automatic lexical fallback if embeddings are unavailable). Top-K snippets are passed to the LLM with strict citation instructions, returning grounded answers and highlighted source snippets.

### 3. Voice Pipeline (`src/hooks/useVoiceInput.ts` & `/api/transcribe`)
- **Primary**: Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) streams interim and final transcripts directly in Chrome, Edge, and Safari.
- **Fallback**: In browsers without Web Speech API, `MediaRecorder` captures audio and posts it to `/api/transcribe`, where Gemini transcribes the audio into punctuated text.

---

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── health/route.ts          # Checks configured AI provider status
│   │   ├── ocr/route.ts             # Multimodal handwriting OCR endpoint
│   │   ├── parse-document/route.ts  # PDF / TXT / MD parser (+ scanned PDF fallback)
│   │   ├── rag/
│   │   │   ├── index/route.ts       # Text chunking & Gemini vector embedding
│   │   │   └── query/route.ts       # Hybrid vector+lexical retrieval & grounded Q&A
│   │   └── transcribe/route.ts      # Gemini audio transcription fallback
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── CameraModal.tsx              # Live webcam capture modal
│   ├── DocumentPreviewPane.tsx      # Left pane: library switcher, zoomable image & highlighted doc preview
│   ├── NoteLensWorkspace.tsx        # Main split-view coordinator & IndexedDB persistence
│   ├── NotesEditorPanel.tsx         # Right pane: Markdown/Plain Text editor, voice notes, copy/export
│   └── RagChatPanel.tsx             # Right pane: Grounded RAG chat, voice query & source snippets
├── hooks/
│   └── useVoiceInput.ts             # Web Speech API + Gemini audio fallback hook
├── lib/
│   ├── ai-client.ts                 # Gemini SDK & OpenRouter client helpers
│   ├── pdf.ts                       # unpdf extraction + scanned PDF fallback
│   ├── rag.ts                       # Chunking, cosine similarity, hybrid retrieval & store
│   └── storage.ts                   # Client IndexedDB workspace persistence
└── types/
    └── index.ts                     # Shared TypeScript interfaces
```

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and add your Gemini API key:
   ```bash
   cp .env.example .env.local
   ```
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
   *(Optional)* If you prefer OpenRouter for vision & chat, set `OPENROUTER_API_KEY` in `.env.local`.

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Deploying to Vercel

1. Import `https://github.com/0Tusharbhardwaj/newwone` in [Vercel](https://vercel.com/new).
2. Add `GEMINI_API_KEY` in **Project Settings → Environment Variables**.
3. Deploy—no external vector database or local build step is required.
4. Once deployed on HTTPS, you can also install it from your browser ("Add to Home Screen" / "Install App") via the built-in Web App Manifest (`src/app/manifest.ts`), and use live Camera capture + Voice input directly.

> **Large File Support on Vercel:** PDF, TXT, and MD files (up to **50 MB**) are parsed directly in the browser using `unpdf` (with per-page JPEG OCR fallback for scanned PDFs), and embeddings/queries are batched cleanly so requests stay well below Vercel's 4.5 MB serverless payload limit. Images and camera captures are also automatically compressed client-side before `/api/ocr`.
