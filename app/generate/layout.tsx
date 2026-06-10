import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Generate — v0 Cartoonify",
  description: "AI is generating your cartoonified video",
}

export default function GenerateLayout({ children }: { children: React.ReactNode }) {
  return children
}
