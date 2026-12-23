import type { Metadata } from "next";
import { HumanBuilder } from "@/components/human-builder";

export const metadata: Metadata = {
  title: "Guided mode",
  description: "Fill in a form and download a finished profile or resume as Markdown, a web page, or JSON Resume.",
  alternates: { canonical: "/human" },
};

export default function HumanModePage() {
  return <HumanBuilder />;
}
