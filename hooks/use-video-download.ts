"use client"

import { useState, useCallback } from "react"
import {
  isMobileDevice,
  slugify,
  triggerDownload,
  fetchCompositeBlob,
} from "@/lib/video-composite"

interface UseVideoDownloadOptions {
  resultUrl: string | null
  pipVideoUrl: string | null
  showPip: boolean
  pipAspectRatio: "9:16" | "16:9" | "fill"
  characterName?: string | null
}

interface UseVideoDownloadReturn {
  isDownloading: boolean
  downloadProgress: number
  handleDownload: () => Promise<void>
}

export function useVideoDownload({
  resultUrl,
  pipVideoUrl,
  showPip,
  pipAspectRatio,
  characterName,
}: UseVideoDownloadOptions): UseVideoDownloadReturn {
  const [isDownloading, setIsDownloading] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState(0)

  const handleDownload = useCallback(async () => {
    if (!resultUrl) return

    const slug = characterName ? slugify(characterName) : "video"
    const pipSuffix = showPip && pipVideoUrl ? "-pip" : ""
    const filename = `cartoonify-${slug}${pipSuffix}.mp4`
    const mobile = isMobileDevice()

    try {
      setIsDownloading(true)

      const blob = await fetchCompositeBlob(
        { resultUrl, pipVideoUrl, showPip, pipAspectRatio },
        setDownloadProgress,
      )
      setDownloadProgress(0.95)

      // Deliver to user. On mobile, the native share sheet lets the user
      // Save Video to photos / AirDrop / share to apps.
      if (mobile) {
        const file = new File([blob], filename, { type: "video/mp4" })
        if (navigator.canShare?.({ files: [file] })) {
          setDownloadProgress(1)
          await navigator.share({ files: [file] })
          return
        }
      }

      const blobUrl = URL.createObjectURL(blob)
      triggerDownload(blobUrl, filename)
      setDownloadProgress(1)
    } catch (error) {
      console.error("Download failed:", error)
    } finally {
      setIsDownloading(false)
      setDownloadProgress(0)
    }
  }, [resultUrl, pipVideoUrl, showPip, pipAspectRatio, characterName])

  return {
    isDownloading,
    downloadProgress,
    handleDownload,
  }
}
