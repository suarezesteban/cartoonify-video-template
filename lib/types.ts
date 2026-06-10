// ===========================================
// User Types
// ===========================================

export interface User {
  id: string
  email?: string
  name?: string
  avatar?: string
}

// ===========================================
// Character Types
// ===========================================

export interface Character {
  id: number
  src: string
  name: string
  dbId?: number // Database ID for custom/user-uploaded characters
  /** Per-aspect-ratio images (AI-generated characters get all 3) */
  sources?: { "9:16"?: string; "1:1"?: string; "16:9"?: string }
}

// ===========================================
// Video Generation Types
// ===========================================

export interface WorkflowStatus {
  step: "starting" | "uploading" | "generating" | "processing" | "complete" | "error"
  message: string
  progress: number
}

export interface GenerationRecord {
  id: number
  user_id: string
  video_url: string
  character_name?: string
  character_image_url?: string
  result_url?: string
  status: "uploading" | "pending" | "processing" | "completed" | "failed"
  error_message?: string
  created_at: string
  updated_at: string
}

/**
 * Public-safe view of a generation row — what the shareable /{uuid} page and
 * the public polling endpoint expose. Never includes user_id / user_email /
 * run_id.
 */
export interface PublicGeneration {
  id: number
  uuid: string
  video_url: string | null
  source_video_url: string | null
  character_name: string | null
  character_image_url: string | null
  aspect_ratio: "9:16" | "16:9" | "fill"
  source_video_aspect_ratio: "9:16" | "16:9" | "fill"
  status: "uploading" | "pending" | "processing" | "completed" | "failed" | "cancelled"
  error_message: string | null
  cost_usd: string | null
  created_at: string | Date
  completed_at: string | Date | null
}

// ===========================================
// API Response Types
// ===========================================

export interface ReferenceImage {
  id: number
  name: string
  image_url: string
  sources?: Record<string, string>
}

export interface ReferenceImagesResponse {
  images: ReferenceImage[]
}

export interface GenerateResponse {
  success: boolean
  generationId?: number
  error?: string
}
