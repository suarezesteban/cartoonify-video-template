"use client"

import { useState, useEffect, type ReactNode } from "react"
import Image from "next/image"
import { Github } from "lucide-react"

const REPO_URL = "https://github.com/suarezesteban/cartoonify-video-template"

/** Pipeline explainer shown in the "how it works" modal. */
export const chapters: { title: string; content: ReactNode }[] = [
  {
    title: "Recording",
    content: (
      <>
        The browser&apos;s MediaRecorder API captures a short video clip directly on your device — no uploads until you&apos;re ready.
        Once you pick a character, the recording is sent to{" "}
        <a href="https://vercel.com/docs/storage/vercel-blob" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">Vercel Blob</a>
        {" "}in the background so it&apos;s available for processing without blocking the UI.
      </>
    ),
  },
  {
    title: "Character generation",
    content: (
      <>
        Default characters are pre-made illustrations. Custom characters are generated with{" "}
        <a href="https://x.ai" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">Grok</a>
        {" "}via the{" "}
        <a href="https://sdk.vercel.ai" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">AI SDK</a>
        {" "}through{" "}
        <a href="https://vercel.com/ai-gateway" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">AI Gateway</a>
        . A single 16:9 image is generated with a crop-safe composition, then served at different aspect ratios via Cloudinary so the same character works in portrait, landscape, and square.
      </>
    ),
  },
  {
    title: "Video generation",
    content: (
      <>
        The{" "}
        <a href="https://sdk.vercel.ai" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">AI SDK</a>
        {" "}sends the request through{" "}
        <a href="https://vercel.com/ai-gateway" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">AI Gateway</a>
        {" "}to Kling AI&apos;s Motion Control model. It analyzes facial landmarks, expressions, and head pose frame-by-frame from your recording, then transfers that motion onto the character image to produce the final video.
      </>
    ),
  },
  {
    title: "Orchestration",
    content: (
      <>
        A{" "}
        <a href="https://vercel.com/docs/workflow" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">Vercel Workflow</a>
        {" "}coordinates the entire pipeline: video conversion, AI Gateway calls, result storage, and email notification.
        Workflows are durable — they survive serverless timeouts and browser closes, so your video keeps processing even if you leave the page.
      </>
    ),
  },
]

/** Shared "how it works" modal — pipeline chapters + a fork-on-GitHub invite. */
export function HowItWorksModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Close on Escape. Capture + stopImmediatePropagation so it consumes the key
  // before page-level Escape handlers (e.g. the "back to /pick" one).
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", onKey, { capture: true })
    return () => window.removeEventListener("keydown", onKey, { capture: true })
  }, [open, onClose])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1 text-black/40 transition-colors hover:text-black"
          aria-label="Close"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <h2 className="mb-6 text-lg font-semibold text-black">How it works</h2>

        <div className="space-y-5">
          {chapters.map((chapter, i) => (
            <div key={i} className="flex gap-3.5">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-xs font-semibold text-black/50">
                {i + 1}
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-sm font-medium text-black">{chapter.title}</p>
                <p className="text-[13px] leading-relaxed text-black/50">{chapter.content}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 space-y-3 border-t border-neutral-100 pt-5">
          <p className="text-[13px] leading-relaxed text-black/50">
            This is an open-source template — you can{" "}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">fork it on GitHub</a>
            {" "}and build your own app on top of it.
          </p>
          <p className="text-[13px] leading-relaxed text-black/50">
            Got feedback? Reach out to{" "}
            <a href="https://x.com/estebansuarez" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-black">@estebansuarez</a>
            {" "}on X.
          </p>
        </div>
      </div>
    </div>
  )
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  if (total < 60) return `${total}s`
  return `${Math.floor(total / 60)}m ${total % 60}s`
}

function formatCost(costUsd: string | null | undefined): string | null {
  if (costUsd == null) return null
  const n = Number.parseFloat(String(costUsd))
  return Number.isFinite(n) && n > 0 ? `$${n.toFixed(2)}` : null
}

function durationFrom(createdAt?: string | Date | null, completedAt?: string | Date | null): string | null {
  if (!createdAt || !completedAt) return null
  const start = new Date(createdAt).getTime()
  const end = new Date(completedAt).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null
  return formatDuration((end - start) / 1000)
}

const rowClass =
  "flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-black/80 transition-colors hover:text-black"
const chevron = (
  <svg className="h-4 w-4 shrink-0 text-black/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
  </svg>
)

/**
 * Shared frame for the three states of the generation page (generating /
 * completed / failed) and the in-overlay "details" panel. Renders the common
 * skeleton — character header, status + progress bar, and the footer (how it
 * works · build your own · powered by AI Gateway) — so every state stays in
 * line. Callers pass the status text/meta and the state-specific actions.
 */
export function GenerationLayout({
  characterImageUrl,
  characterName,
  statusTitle,
  statusMeta,
  progress,
  error,
  belowStatus,
  children,
}: {
  characterImageUrl: string | null
  characterName: string | null
  statusTitle: string
  statusMeta?: ReactNode
  /** 0–100. */
  progress: number
  /** Render the bar/title in an error tone. */
  error?: boolean
  /** Notes under the progress bar (elapsed, email, error message). */
  belowStatus?: ReactNode
  /** State-specific actions, above the shared footer. */
  children?: ReactNode
}) {
  const [showHow, setShowHow] = useState(false)
  return (
    <div className="w-full max-w-md">
      {/* Character image + name */}
      <div className="mb-6 flex flex-col items-center">
        {characterImageUrl && (
          <div className="relative mb-3 h-24 w-20 overflow-hidden rounded-xl shadow-md ring-1 ring-black/5">
            <Image
              src={characterImageUrl}
              alt={characterName || ""}
              fill
              className="object-cover object-top"
              sizes="80px"
            />
          </div>
        )}
        {characterName && (
          <p className="text-sm font-medium text-black/70">{characterName}</p>
        )}
      </div>

      {/* Status + progress */}
      <div className="mb-2">
        <div className="mb-1.5 flex items-center justify-between">
          <span className={`text-sm font-medium ${error ? "text-red-600" : "text-black"}`}>{statusTitle}</span>
          {statusMeta != null && (
            <span className="text-sm tabular-nums text-black/50">{statusMeta}</span>
          )}
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
          <div
            className={`h-full rounded-full transition-all duration-1000 ${error ? "bg-red-500" : "bg-black"}`}
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      </div>

      {belowStatus}

      {children && <div className="mt-6 space-y-3">{children}</div>}

      {/* Shared footer: how it works + build your own */}
      <div className="mt-6 divide-y divide-neutral-100 rounded-xl border border-neutral-100">
        <button onClick={() => setShowHow(true)} className={rowClass}>
          See how it works
          {chevron}
        </button>
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={rowClass}>
          Get the source on GitHub
          <Github className="h-3.5 w-3.5 shrink-0 text-black/40" />
        </a>
      </div>

      <a
        href="https://vercel.com/ai-gateway"
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 block text-center text-[11px] text-black/35 transition-colors hover:text-black/60"
      >
        Powered by AI Gateway
      </a>

      <HowItWorksModal open={showHow} onClose={() => setShowHow(false)} />
    </div>
  )
}

interface GenerationSummaryProps {
  characterImageUrl: string | null
  characterName: string | null
  createdAt?: string | Date | null
  completedAt?: string | Date | null
  costUsd?: string | null
  /** Show private stats (duration/cost). Owner-only. */
  isOwner: boolean
  onWatch: () => void
  /** Omit to hide the Share row. */
  onShare?: () => void
  /** True briefly after the link was copied → shows "Link copied". */
  justShared?: boolean
  onGenerateNew: () => void
}

/**
 * Completed-state card (also used as the in-overlay "details" panel). Built on
 * GenerationLayout so it matches the generating/failed states; adds the
 * Watch/Share rows and the primary "Generate new video" CTA.
 */
export function GenerationSummary({
  characterImageUrl,
  characterName,
  createdAt,
  completedAt,
  costUsd,
  isOwner,
  onWatch,
  onShare,
  justShared,
  onGenerateNew,
}: GenerationSummaryProps) {
  const durationLabel = durationFrom(createdAt, completedAt)
  const costLabel = formatCost(costUsd)

  return (
    <GenerationLayout
      characterImageUrl={characterImageUrl}
      characterName={characterName}
      statusTitle="Generated"
      statusMeta={
        isOwner && (durationLabel || costLabel) ? (
          <>
            {durationLabel}
            {durationLabel && costLabel && <span className="px-1.5 text-black/30">·</span>}
            {costLabel}
          </>
        ) : null
      }
      progress={100}
    >
      <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-100">
        <button onClick={onWatch} className={rowClass}>
          Watch video
          {chevron}
        </button>
        {onShare && (
          <button onClick={onShare} className={rowClass}>
            {justShared ? "Link copied" : "Share"}
            <svg className="h-4 w-4 shrink-0 text-black/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              {justShared ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              )}
            </svg>
          </button>
        )}
      </div>

      <button
        onClick={onGenerateNew}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-gray-800"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z" />
        </svg>
        Generate new video
      </button>
    </GenerationLayout>
  )
}
