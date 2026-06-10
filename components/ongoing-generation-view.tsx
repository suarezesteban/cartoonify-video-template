"use client"

import { useRouter } from "next/navigation"
import { useState, useEffect, useRef } from "react"
import useSWR from "swr"
import { useAuth } from "@/components/auth-provider"
import { useViewer } from "@/providers/viewer-context"
import { computeProgress, fetchMedianDuration, _cachedMedian } from "@/components/generation-progress"
import { GenerationSummary, GenerationLayout } from "@/components/generation-summary"
import { useVideoShare } from "@/hooks/use-video-share"
import type { PublicGeneration } from "@/lib/types"

const fetcher = (url: string) => fetch(url).then(res => res.json())

function getStatusMessage(): string {
  return "Generating video..."
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

export function OngoingGenerationView({
  generationId,
  initialGeneration,
  isOwner = true,
}: {
  generationId: number
  /** Server-fetched generation (shareable /{uuid} page) — first paint without a client fetch */
  initialGeneration?: PublicGeneration
  /** False for non-owners viewing a shared /{uuid} link — hides private stats
   * and the "details" button. Defaults true (the creator's own flow). */
  isOwner?: boolean
}) {
  const router = useRouter()
  const { user } = useAuth()
  const { viewVideo } = useViewer()
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const completedRef = useRef(false)

  // With a uuid we can poll the public single-row endpoint (works for
  // anonymous visitors, 1 row instead of 50). Without it (legacy
  // /generate?id=N path) fall back to the authenticated list.
  const uuid = initialGeneration?.uuid
  const key = uuid ? `/api/generations/uuid/${uuid}` : `/api/generations`

  // One SWR subscription per key. While the generation is still pending we
  // poll via a functional refreshInterval (reads the latest data), so there's
  // no second same-key hook racing the first.
  const { data, mutate } = useSWR(
    key,
    fetcher,
    {
      revalidateOnFocus: true,
      dedupingInterval: 500,
      refreshInterval: (latest: any) => {
        const g = (uuid ? latest?.generation : latest?.generations?.find((x: any) => x.id === generationId)) ?? initialGeneration
        const status = g?.status
        return status === "uploading" || status === "pending" || status === "processing" ? 3000 : 0
      },
    }
  )

  const generation = (uuid
    ? data?.generation
    : data?.generations?.find((g: any) => g.id === generationId)
  ) ?? initialGeneration

  // Share for the summary screen (copies the public link on desktop).
  const { justCopied: justShared, handleShare } = useVideoShare({
    resultUrl: generation?.video_url ?? null,
    pipVideoUrl: generation?.source_video_url ?? null,
    showPip: true,
    pipAspectRatio: generation?.source_video_aspect_ratio ?? "fill",
    characterName: generation?.character_name ?? null,
    uuid: generation?.uuid,
  })

  // Listen for refresh events
  useEffect(() => {
    const handleRefresh = () => mutate()
    window.addEventListener("refresh-generations", handleRefresh)
    return () => window.removeEventListener("refresh-generations", handleRefresh)
  }, [mutate])

  // Fetch median duration
  useEffect(() => {
    fetchMedianDuration()
  }, [])

  // Elapsed time counter
  useEffect(() => {
    if (!generation?.created_at) return
    const startTime = new Date(generation.created_at).getTime()
    const update = () => setElapsedSeconds(Math.floor((Date.now() - startTime) / 1000))
    update()
    const interval = setInterval(update, 1000)
    return () => clearInterval(interval)
  }, [generation?.created_at])

  // Auto-open viewer on completion
  useEffect(() => {
    if (!generation || completedRef.current) return
    // Arriving via the viewer's "more" button (/{uuid}?stats=1) means the user
    // wants the completion summary, not the video overlay — don't auto-open.
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("stats")) {
      completedRef.current = true
      return
    }
    if (generation.status === "completed" && generation.video_url) {
      // Set the guard before opening so a re-render mid-effect can't double-open.
      completedRef.current = true
      viewVideo({
        videoUrl: generation.video_url,
        sourceVideoUrl: generation.source_video_url || null,
        sourceAspectRatio: generation.source_video_aspect_ratio || "fill",
        generatedAspectRatio: generation.aspect_ratio || "fill",
        characterName: generation.character_name,
        characterImageUrl: generation.character_image_url,
        uuid: generation.uuid,
        createdAt: generation.created_at,
        completedAt: generation.completed_at,
        costUsd: generation.cost_usd,
        isOwner,
      })
    }
  }, [generation, viewVideo, isOwner])

  // Escape key → close modal or /pick.
  // Skip the /pick redirect once the generation is completed: the viewer overlay
  // is open and its own Escape handler should consume the key (we want to reveal
  // the completion screen, not bounce the user to /pick).
  const isCompleted = generation?.status === "completed"
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (isCompleted) return
      router.push("/pick")
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [router, isCompleted])

  // Generation not found yet (still loading)
  if (!generation) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-black/20 border-t-black" />
      </div>
    )
  }

  // Completed — show finished-video summary. The viewer overlay sits on top
  // when open; closing it reveals this screen instead of a blank page.
  if (generation.status === "completed") {
    const reopenViewer = () => {
      if (!generation.video_url) return
      viewVideo({
        videoUrl: generation.video_url,
        sourceVideoUrl: generation.source_video_url || null,
        sourceAspectRatio: generation.source_video_aspect_ratio || "fill",
        generatedAspectRatio: generation.aspect_ratio || "fill",
        characterName: generation.character_name,
        characterImageUrl: generation.character_image_url,
        uuid: generation.uuid,
        createdAt: generation.created_at,
        completedAt: generation.completed_at,
        costUsd: generation.cost_usd,
        isOwner,
      })
    }

    return (
      <div className="flex h-full w-full flex-col items-center overflow-y-auto bg-white px-6 py-10 md:justify-center md:py-6">
        <GenerationSummary
          characterImageUrl={generation.character_image_url}
          characterName={generation.character_name}
          createdAt={generation.created_at}
          completedAt={generation.completed_at}
          costUsd={generation.cost_usd}
          isOwner={isOwner}
          onWatch={reopenViewer}
          onShare={handleShare}
          justShared={justShared}
          onGenerateNew={() => router.push("/pick")}
        />
      </div>
    )
  }

  // Failed
  if (generation.status === "failed" || generation.status === "cancelled") {
    return (
      <div className="flex h-full w-full flex-col items-center overflow-y-auto bg-white px-6 py-10 md:justify-center md:py-6">
        <GenerationLayout
          characterImageUrl={generation.character_image_url}
          characterName={generation.character_name}
          statusTitle="Generation failed"
          progress={100}
          error
          belowStatus={
            <p className="mt-2 text-sm text-black/60">
              {generation.error?.summary || generation.error_message || "Something went wrong"}
            </p>
          }
        >
          <button
            onClick={() => router.push("/pick")}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-gray-800"
          >
            Generate new video
          </button>
        </GenerationLayout>
      </div>
    )
  }

  const progress = computeProgress(elapsedSeconds, _cachedMedian)
  const statusMessage = getStatusMessage()

  return (
    <div className="flex h-full w-full flex-col items-center overflow-y-auto bg-white px-6 py-10 md:justify-center md:py-6">
      <GenerationLayout
        characterImageUrl={generation.character_image_url}
        characterName={generation.character_name}
        statusTitle={statusMessage}
        statusMeta={`${Math.round(progress)}%`}
        progress={progress}
        belowStatus={
          <>
            <p className="mt-1.5 text-right text-xs tabular-nums text-black/40">
              Elapsed: {formatTime(elapsedSeconds)}
            </p>
            {user?.email && (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-black/[0.03] px-4 py-3">
                <svg className="h-4 w-4 shrink-0 text-black/40" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0l-9.75 6.75L2.25 6.75" />
                </svg>
                <p className="text-[13px] text-black/50">
                  We&apos;ll email you at <span className="font-medium text-black/70">{user.email}</span> when it&apos;s ready
                </p>
              </div>
            )}
          </>
        }
      />
    </div>
  )
}
