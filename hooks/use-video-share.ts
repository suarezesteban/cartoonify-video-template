"use client"

import { useState, useCallback } from "react"
import {
  isMobileDevice,
  slugify,
  triggerDownload,
  fetchCompositeBlob,
} from "@/lib/video-composite"

interface UseVideoShareOptions {
  resultUrl: string | null
  pipVideoUrl: string | null
  showPip: boolean
  pipAspectRatio: "9:16" | "16:9" | "fill"
  characterName?: string | null
  /** UUID of the generation — used to build the public /{uuid} share link. */
  uuid?: string | null
}

interface UseVideoShareReturn {
  isSharing: boolean
  shareProgress: number
  /** True briefly after the link is copied to the clipboard (desktop fallback). */
  justCopied: boolean
  handleShare: () => Promise<void>
}

/**
 * Share the result.
 * - Mobile: shares the composited .mp4 file via the native share sheet
 *   (send to apps, save to photos, AirDrop, etc.).
 * - Desktop: shares the public /{uuid} link via the native share sheet when
 *   available, falling back to copying the link to the clipboard.
 */
export function useVideoShare({
  resultUrl,
  pipVideoUrl,
  showPip,
  pipAspectRatio,
  characterName,
  uuid,
}: UseVideoShareOptions): UseVideoShareReturn {
  const [isSharing, setIsSharing] = useState(false)
  const [shareProgress, setShareProgress] = useState(0)
  const [justCopied, setJustCopied] = useState(false)

  const shareFile = useCallback(async () => {
    if (!resultUrl) return

    const slug = characterName ? slugify(characterName) : "video"
    const pipSuffix = showPip && pipVideoUrl ? "-pip" : ""
    const filename = `cartoonify-${slug}${pipSuffix}.mp4`

    try {
      setIsSharing(true)

      const blob = await fetchCompositeBlob(
        { resultUrl, pipVideoUrl, showPip, pipAspectRatio },
        setShareProgress,
      )
      setShareProgress(1)

      const file = new File([blob], filename, { type: "video/mp4" })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
        return
      }

      // No file-share support — fall back to a plain download.
      const blobUrl = URL.createObjectURL(blob)
      triggerDownload(blobUrl, filename)
    } catch (error) {
      // AbortError = user dismissed the share sheet; not worth logging.
      if ((error as Error)?.name !== "AbortError") {
        console.error("Share failed:", error)
      }
    } finally {
      setIsSharing(false)
      setShareProgress(0)
    }
  }, [resultUrl, pipVideoUrl, showPip, pipAspectRatio, characterName])

  const shareLink = useCallback(async () => {
    if (!uuid) return
    const url = `${window.location.origin}/${uuid}`

    // Desktop: just copy the public link to the clipboard (no OS share sheet).
    try {
      await navigator.clipboard.writeText(url)
      setJustCopied(true)
      setTimeout(() => setJustCopied(false), 2000)
    } catch (error) {
      console.error("Copy link failed:", error)
    }
  }, [uuid])

  const handleShare = useCallback(async () => {
    if (isMobileDevice()) {
      await shareFile()
    } else {
      await shareLink()
    }
  }, [shareFile, shareLink])

  return {
    isSharing,
    shareProgress,
    justCopied,
    handleShare,
  }
}
