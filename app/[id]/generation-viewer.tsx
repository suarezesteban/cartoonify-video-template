"use client"

import { OngoingGenerationView } from "@/components/ongoing-generation-view"
import type { PublicGeneration } from "@/lib/types"

export function GenerationViewer({
  generation,
  isOwner,
}: {
  generation: PublicGeneration
  isOwner: boolean
}) {
  // OngoingGenerationView renders the right state (uploading / processing /
  // completed / failed) and auto-opens the viewer overlay on completion.
  // The server-fetched generation seeds the first paint (no client fetch
  // needed) and lets anonymous visitors view shared links.
  return <OngoingGenerationView generationId={generation.id} initialGeneration={generation} isOwner={isOwner} />
}
