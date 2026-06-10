"use client"

import { createContext, useContext, useState, useCallback, useMemo, type ReactNode } from "react"

export interface ViewerData {
  videoUrl: string
  sourceVideoUrl: string | null
  sourceAspectRatio: "9:16" | "16:9" | "fill"
  generatedAspectRatio: "9:16" | "16:9" | "fill"
  characterName: string | null
  characterImageUrl: string | null
  uuid?: string
  /** True when the current viewer owns this generation. Gates owner-only UI
   * (the "more"/summary button and private stats) off public shared views. */
  isOwner?: boolean
  /** ISO timestamp (or Date) when generation was created, used to show elapsed time */
  createdAt?: string | Date | null
  /** ISO timestamp (or Date) when generation completed */
  completedAt?: string | Date | null
  /** Real cost in USD reported by AI Gateway (string, e.g. "0.21"). Falls back to estimate if null. */
  costUsd?: string | null
}

export interface ViewerError {
  message: string
  characterName: string | null
  characterImageUrl: string | null
}

interface ViewerContextValue {
  /** Currently viewed generation (video or error) */
  data: ViewerData | null
  error: ViewerError | null
  /** Open the video player overlay */
  viewVideo: (data: ViewerData) => void
  /** Show an error overlay */
  viewError: (error: ViewerError) => void
  /** Close the overlay */
  close: () => void
}

const ViewerContext = createContext<ViewerContextValue | null>(null)

export function ViewerProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<ViewerData | null>(null)
  const [error, setError] = useState<ViewerError | null>(null)

  const viewVideo = useCallback((d: ViewerData) => {
    setError(null)
    setData(d)
  }, [])

  const viewError = useCallback((e: ViewerError) => {
    setData(null)
    setError(e)
  }, [])

  const close = useCallback(() => {
    setData(null)
    setError(null)
  }, [])

  const value = useMemo(
    () => ({ data, error, viewVideo, viewError, close }),
    [data, error, viewVideo, viewError, close],
  )

  return (
    <ViewerContext.Provider value={value}>
      {children}
    </ViewerContext.Provider>
  )
}

export function useViewer(): ViewerContextValue {
  const ctx = useContext(ViewerContext)
  if (!ctx) throw new Error("useViewer must be used within ViewerProvider")
  return ctx
}
