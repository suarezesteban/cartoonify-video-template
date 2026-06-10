import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Record Video — v0 Cartoonify",
  description: "Record a short video of yourself to cartoonify with AI",
}

export default function RecordLayout({ children }: { children: React.ReactNode }) {
  return children
}
