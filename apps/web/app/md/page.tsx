import type { Metadata } from "next";
import { MarkdownEditor } from "@/components/markdown-editor";

export const metadata: Metadata = {
  title: "Markdown mode",
  description: "Edit a profile or resume as Markdown with validation and a live preview, in your browser.",
  alternates: { canonical: "/md" },
};

export default function MarkdownModePage() {
  return <MarkdownEditor />;
}
