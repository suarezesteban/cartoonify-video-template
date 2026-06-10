// Shared client helpers for fetching the Cloudinary-composited result video.
// Used by both the download hook (save to disk / share file) and the share hook.

export interface CompositeParams {
  resultUrl: string
  pipVideoUrl: string | null
  showPip: boolean
  pipAspectRatio: "9:16" | "16:9" | "fill"
}

export function isMobileDevice(): boolean {
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
}

export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
}

export function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  if (url.startsWith("blob:")) {
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}

/**
 * Stream-fetch a video with progress tracking.
 * Returns the video as a Blob. Falls back to .blob() if streaming
 * isn't available or content-length is unknown.
 */
export async function fetchWithProgress(
  url: string,
  onProgress: (progress: number) => void,
): Promise<Blob> {
  const res = await fetch(url)
  if (!res.ok) {
    const errText = res.headers.get("x-cld-error") || res.statusText
    throw new Error(`Download failed: ${res.status} ${errText}`)
  }

  const contentLength = res.headers.get("content-length")
  const total = contentLength ? parseInt(contentLength, 10) : 0

  if (!res.body || !total) {
    // Can't stream — download all at once
    onProgress(0.5)
    const blob = await res.blob()
    onProgress(1)
    return blob
  }

  const reader = res.body.getReader()
  const chunks: BlobPart[] = []
  let received = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value as BlobPart)
    received += value.length
    onProgress(received / total)
  }

  return new Blob(chunks, { type: "video/mp4" })
}

/**
 * Resolve the Cloudinary composite (video + PiP overlay) and stream it into a
 * Blob. Falls back to the raw result video (no PiP) if Cloudinary can't process
 * it. `onProgress` reports overall progress in [0, 1].
 */
export async function fetchCompositeBlob(
  params: CompositeParams,
  onProgress: (progress: number) => void,
): Promise<Blob> {
  onProgress(0.05)

  const search = new URLSearchParams({
    main: params.resultUrl,
    ...(params.pipVideoUrl ? { pip: params.pipVideoUrl } : {}),
    showPip: String(params.showPip),
    pipAspectRatio: params.pipAspectRatio,
  })
  const apiRes = await fetch(`/api/download?${search}`)
  if (!apiRes.ok) {
    // Cloudinary isn't configured (503) or the request failed — there's no
    // composite to fetch, so download the raw generated MP4 (no PiP/watermark).
    onProgress(0.1)
    return await fetchWithProgress(params.resultUrl, (p) => onProgress(0.1 + p * 0.85))
  }

  const { url } = await apiRes.json() as { url: string }
  onProgress(0.1)

  try {
    return await fetchWithProgress(url, (p) => onProgress(0.1 + p * 0.85))
  } catch {
    console.warn("Cloudinary composite failed, downloading raw video (no PiP)")
    onProgress(0.15)
    return await fetchWithProgress(params.resultUrl, (p) => onProgress(0.15 + p * 0.8))
  }
}
