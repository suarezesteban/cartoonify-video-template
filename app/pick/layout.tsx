import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Choose a Character — v0 Cartoonify",
  description: "Pick a cartoon character to cartoonify yourself into using AI",
}

export default function PickLayout({ children }: { children: React.ReactNode }) {
  return children
}
