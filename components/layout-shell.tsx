"use client"

import { useCallback, useRef, useState, useEffect, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { SidebarStrip } from "@/components/sidebar-strip"
import { useViewer } from "@/providers/viewer-context"
import { useVideoDownload } from "@/hooks/use-video-download"
import { useVideoShare } from "@/hooks/use-video-share"
import { useCloudinaryPrewarm } from "@/hooks/use-cloudinary-prewarm"
import { GenerationSummary } from "@/components/generation-summary"
import { cn } from "@/lib/utils"

function toMp4Url(url: string | null, opts?: { pipSize?: boolean }): string | null {
  if (!url) return null
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
  if (!cloudName) return url
  if (!url.includes(".public.blob.vercel-storage.com")) return url
  const transforms = opts?.pipSize
    ? "w_480,q_auto,f_mp4,vc_h264,ac_aac"
    : "f_mp4,vc_h264,ac_aac"
  return `https://res.cloudinary.com/${cloudName}/video/fetch/${transforms}/${encodeURIComponent(url)}`
}

export function LayoutShell({ children }: { children: ReactNode }) {
  const viewer = useViewer()

  // Escape key closes viewer overlay
  const viewerCloseRef = useRef(viewer.close)
  viewerCloseRef.current = viewer.close
  const isViewerOpen = !!viewer.data || !!viewer.error
  useEffect(() => {
    if (!isViewerOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        viewerCloseRef.current()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isViewerOpen])

  return (
    <main className="relative flex h-[100dvh] flex-row overflow-hidden bg-white">
      {/* Main content area */}
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden">
        {children}

        {/* Video Viewer Overlay — inside content area so sidebar stays visible */}
        {viewer.data && <VideoOverlay />}

        {/* Error Viewer Overlay */}
        {viewer.error && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-white">
          <button
            onClick={viewer.close}
            aria-label="Close"
            className="absolute left-4 top-4 z-50 flex h-10 w-10 items-center justify-center rounded-full bg-black/10 text-black transition-colors hover:bg-black/20"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <div className="flex flex-col items-center gap-5 px-8">
            {viewer.error.characterImageUrl && (
              <div className="h-20 w-20 overflow-hidden rounded-xl bg-neutral-100 ring-1 ring-neutral-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={viewer.error.characterImageUrl} alt="" className="h-full w-full object-cover object-top" />
              </div>
            )}
            <div className="max-w-xs text-center">
              <p className="mb-3 text-xl font-pixel text-black">Generation Failed</p>
              <p className="text-sm leading-relaxed text-black/70">{viewer.error.message}</p>
            </div>
            <button
              onClick={viewer.close}
              className="rounded-lg bg-black px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-gray-800"
            >
              close
            </button>
          </div>
        </div>
      )}
      </div>

      {/* Sidebar Strip */}
      <SidebarStrip />
    </main>
  )
}

/** Fullscreen video player overlay — reads from ViewerContext, owns all player state */
function VideoOverlay() {
  const { data, close } = useViewer()
  const router = useRouter()
  const mainVideoRef = useRef<HTMLVideoElement>(null)
  const pipVideoRef = useRef<HTMLVideoElement>(null)

  const [showPip, setShowPip] = useState(true)
  const [videoProgress, setVideoProgress] = useState(0)
  const [mainReady, setMainReady] = useState(false)
  const [pipReady, setPipReady] = useState(false)
  // Summary/"details" panel — rendered inline (no navigation) so it opens
  // instantly with zero flash, straight from the data we already hold.
  const [showSummary, setShowSummary] = useState(false)
  const progressBarRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)

  // Reset ready state when a different video opens
  const prevVideoUrlRef = useRef<string | null>(null)

  if (!data) return null

  const { videoUrl, sourceVideoUrl, sourceAspectRatio, generatedAspectRatio, characterName } = data
  const pipSrc = toMp4Url(sourceVideoUrl, { pipSize: true }) || sourceVideoUrl

  if (videoUrl !== prevVideoUrlRef.current) {
    prevVideoUrlRef.current = videoUrl
    if (mainReady) setMainReady(false)
    if (pipReady) setPipReady(false)
    if (showSummary) setShowSummary(false)
  }
  const hasPipSource = !!sourceVideoUrl
  const pipAspectRatio = sourceAspectRatio

  // Spacebar to toggle play/pause
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault()
        const main = mainVideoRef.current
        if (!main) return
        if (main.paused) { main.play(); pipVideoRef.current?.play() }
        else { main.pause(); pipVideoRef.current?.pause() }
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  // Drag to seek on progress bar (mouse + touch)
  const seekToPosition = useCallback((clientX: number) => {
    const bar = progressBarRef.current
    const main = mainVideoRef.current
    if (!bar || !main || !main.duration) return
    const rect = bar.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    main.currentTime = pct * main.duration
  }, [])

  useEffect(() => {
    const bar = progressBarRef.current
    if (!bar) return
    const onMouseMove = (e: MouseEvent) => { if (isDraggingRef.current) seekToPosition(e.clientX) }
    const onMouseUp = () => { isDraggingRef.current = false }
    const onTouchMove = (e: TouchEvent) => { if (isDraggingRef.current && e.touches[0]) seekToPosition(e.touches[0].clientX) }
    const onTouchEnd = () => { isDraggingRef.current = false }
    // Passive: these never preventDefault, so they shouldn't block scrolling.
    window.addEventListener("mousemove", onMouseMove, { passive: true })
    window.addEventListener("mouseup", onMouseUp, { passive: true })
    window.addEventListener("touchmove", onTouchMove, { passive: true })
    window.addEventListener("touchend", onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener("mousemove", onMouseMove)
      window.removeEventListener("mouseup", onMouseUp)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("touchend", onTouchEnd)
    }
  }, [seekToPosition])

  // Download uses raw blob URL (Cloudinary API validates blob URLs)
  // Playback uses pipSrc (Cloudinary-converted MP4 for cross-browser)
  const { isDownloading, downloadProgress, handleDownload } = useVideoDownload({
    resultUrl: videoUrl,
    pipVideoUrl: sourceVideoUrl,
    showPip,
    pipAspectRatio,
    characterName,
  })

  const { isSharing, shareProgress, justCopied, handleShare } = useVideoShare({
    resultUrl: videoUrl,
    pipVideoUrl: sourceVideoUrl,
    showPip,
    pipAspectRatio,
    characterName,
    uuid: data.uuid,
  })

  useCloudinaryPrewarm({
    resultUrl: videoUrl,
    pipVideoUrl: sourceVideoUrl,
    showPip,
  })

  return (
    <div className="fixed inset-0 z-40 bg-black md:absolute">
      {/* Close button */}
      <button
        onClick={close}
        aria-label="Close"
        className="absolute left-4 top-4 z-50 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/70"
      >
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      <video
        key={videoUrl}
        ref={mainVideoRef}
        src={videoUrl}
        muted
        loop
        playsInline
        preload="auto"
        className={cn(
          "h-full w-full cursor-pointer transition-opacity duration-200",
          generatedAspectRatio === "9:16" ? "object-cover md:object-contain"
            : generatedAspectRatio === "16:9" ? "object-contain md:object-cover"
            : "object-contain",
          mainReady ? "opacity-100" : "opacity-0"
        )}
        onClick={() => {
          const main = mainVideoRef.current
          if (!main) return
          if (main.paused) { main.play(); pipVideoRef.current?.play() }
          else { main.pause(); pipVideoRef.current?.pause() }
        }}
        onLoadedData={() => {
          const main = mainVideoRef.current
          if (!main) return
          main.currentTime = 0
          main.muted = false
          main.play()
          setMainReady(true)
        }}
        onSeeked={() => {
          if (pipVideoRef.current && mainVideoRef.current) {
            pipVideoRef.current.currentTime = mainVideoRef.current.currentTime
          }
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget
          if (v.duration && !isDraggingRef.current) setVideoProgress(v.currentTime / v.duration)
          const pip = pipVideoRef.current
          if (pip && v) {
            const diff = Math.abs(pip.currentTime - v.currentTime)
            if (diff > 0.15) pip.currentTime = v.currentTime
          }
        }}
      />

      {/* PiP video — fades in independently when ready */}
      {hasPipSource && (
        <div className={cn(
          "absolute bottom-20 right-4 overflow-hidden rounded-lg border-2 border-black/20 shadow-lg transition-opacity duration-300",
          showPip && pipReady ? "opacity-100" : "pointer-events-none opacity-0",
          pipAspectRatio === "9:16" && "aspect-[9/16] h-28 md:h-40",
          pipAspectRatio !== "9:16" && "aspect-video w-28 md:w-48"
        )}>
          <video
            ref={pipVideoRef}
            src={pipSrc || ""}
            muted loop playsInline preload="auto"
            className="h-full w-full object-cover"
            onLoadedData={() => {
              const pip = pipVideoRef.current
              const main = mainVideoRef.current
              if (!pip) return
              // Sync PiP to main's current position and play
              if (main) {
                pip.currentTime = main.currentTime
                if (!main.paused) pip.play()
              } else {
                pip.play()
              }
              setPipReady(true)
            }}
          />
        </div>
      )}

      {/* Controls */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-3 bg-gradient-to-t from-black/70 via-black/40 to-transparent px-4 pb-4 pt-10">
        <div
          ref={progressBarRef}
          className="h-2 w-full cursor-pointer rounded-full bg-white/20 touch-none"
          onMouseDown={(e) => { isDraggingRef.current = true; seekToPosition(e.clientX) }}
          onTouchStart={(e) => { isDraggingRef.current = true; if (e.touches[0]) seekToPosition(e.touches[0].clientX) }}
          onClick={(e) => seekToPosition(e.clientX)}
        >
          <div className="pointer-events-none h-full rounded-full bg-white" style={{ width: `${videoProgress * 100}%` }} />
        </div>
        <div className="flex items-center justify-center gap-2.5">
          <button
            disabled={isDownloading}
            onClick={handleDownload}
            className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-[13px] font-medium text-white backdrop-blur-sm transition-all hover:bg-white/25 active:scale-95 disabled:opacity-70"
          >
            {isDownloading ? (
              <>
                <svg className="h-3 w-3 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                {Math.round(downloadProgress * 100)}%
              </>
            ) : (
              <>
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                download
              </>
            )}
          </button>
          <button
            disabled={isSharing}
            onClick={handleShare}
            className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-[13px] font-medium text-white backdrop-blur-sm transition-all hover:bg-white/25 active:scale-95 disabled:opacity-70"
          >
            {isSharing ? (
              <>
                <svg className="h-3 w-3 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                {Math.round(shareProgress * 100)}%
              </>
            ) : justCopied ? (
              <>
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                copied
              </>
            ) : (
              <>
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                </svg>
                share
              </>
            )}
          </button>
          {data.isOwner && (
            <button
              onClick={() => setShowSummary(true)}
              className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-[13px] font-medium text-white backdrop-blur-sm transition-all hover:bg-white/25 active:scale-95"
            >
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              details
            </button>
          )}
          {hasPipSource && (
            <button
              onClick={() => setShowPip(!showPip)}
              className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[13px] font-medium text-white backdrop-blur-sm transition-all hover:bg-white/25 active:scale-95"
            >
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <rect x="12" y="10" width="8" height="5" rx="1" />
              </svg>
              pip
            </button>
          )}
        </div>
      </div>

      {/* Inline summary ("details") — instant, no navigation/flash */}
      {showSummary && (
        <div className="absolute inset-0 z-50 flex flex-col items-center overflow-y-auto bg-white px-6 py-10 md:justify-center md:py-6">
          <button
            onClick={() => setShowSummary(false)}
            className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-black transition-colors hover:bg-black/10"
            aria-label="Back to video"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <GenerationSummary
            characterImageUrl={data.characterImageUrl}
            characterName={characterName}
            createdAt={data.createdAt}
            completedAt={data.completedAt}
            costUsd={data.costUsd}
            isOwner={!!data.isOwner}
            onWatch={() => setShowSummary(false)}
            onShare={handleShare}
            justShared={justCopied}
            onGenerateNew={() => { close(); router.push("/pick") }}
          />
        </div>
      )}
    </div>
  )
}
