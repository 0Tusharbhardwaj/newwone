import type { ChatMessage, DocumentItem, TextChunk } from "@/types";

const DB_NAME = "notelens-ai-db";
const DB_VERSION = 1;
const STORE_NAME = "workspace";

interface WorkspaceSnapshot {
  documents: DocumentItem[];
  chunks: TextChunk[];
  messages: ChatMessage[];
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function loadWorkspace(): Promise<WorkspaceSnapshot> {
  try {
    const db = await openDatabase();
    return await new Promise<WorkspaceSnapshot>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get("snapshot");
      req.onsuccess = () => {
        const data = req.result as WorkspaceSnapshot | undefined;
        resolve(
          data ?? {
            documents: [],
            chunks: [],
            messages: [],
          }
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return { documents: [], chunks: [], messages: [] };
  }
}

export async function saveWorkspace(snapshot: WorkspaceSnapshot): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(snapshot, "snapshot");
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore persistence errors in restricted browsing modes
  }
}

export async function clearWorkspace(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete("snapshot");
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore
  }
}
