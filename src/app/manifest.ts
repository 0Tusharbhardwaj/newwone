import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NoteLens AI",
    short_name: "NoteLens",
    description:
      "Scan handwritten notes into structured Markdown, index PDF/text documents for grounded RAG Q&A, and dictate notes or queries by voice.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#4f46e5",
  };
}
