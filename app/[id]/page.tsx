import { cache } from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getGenerationByUuid } from "@/lib/db"
import { getAnonId } from "@/lib/anon-id"
import { GenerationViewer } from "./generation-viewer"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Dedupe the DB lookup between generateMetadata and the page render
const getGeneration = cache(getGenerationByUuid)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  if (!UUID_RE.test(id)) return { title: "Not found — Cartoonify" }

  const gen = await getGeneration(id)
  if (!gen) return { title: "Not found — Cartoonify" }

  const title = gen.character_name
    ? `${gen.character_name} — Cartoonify`
    : "Cartoonify"
  const description = gen.character_name
    ? `Watch this ${gen.character_name} cartoonify video`
    : "Watch this cartoonify video"
  const image = gen.character_image_url || undefined

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      ...(image ? { images: [{ url: image }] } : {}),
      type: gen.video_url ? "video.other" : "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  }
}

export default async function GenerationSharePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()

  const gen = await getGeneration(id)
  if (!gen) notFound()

  // Is the current viewer the creator? Owner-only UI (the "details" summary +
  // private cost/duration stats) is gated on this. Read-only cookie access —
  // this is a Server Component, so we must not mint a cookie here.
  const anonId = await getAnonId()
  const isOwner = !!anonId && anonId === gen.user_id

  // Only pass public fields to the client — this page is shareable, so the
  // serialized props must not leak user_id / run_id. Cost is the creator's
  // spend, so it's only sent to the owner.
  return (
    <GenerationViewer
      isOwner={isOwner}
      generation={{
        id: gen.id,
        uuid: gen.uuid,
        video_url: gen.video_url,
        source_video_url: gen.source_video_url,
        character_name: gen.character_name,
        character_image_url: gen.character_image_url,
        aspect_ratio: gen.aspect_ratio,
        source_video_aspect_ratio: gen.source_video_aspect_ratio,
        status: gen.status,
        error_message: gen.error_message,
        cost_usd: isOwner ? gen.cost_usd : null,
        created_at: gen.created_at,
        completed_at: gen.completed_at,
      }}
    />
  )
}
