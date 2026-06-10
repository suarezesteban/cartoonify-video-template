import { neon, type NeonQueryFunction } from "@neondatabase/serverless"

// Lazily create the Neon client on first query. This lets the app build and be
// imported without DATABASE_URL set (it's only required at request time), so a
// freshly-cloned template can `next build` before the DB is configured.
let client: NeonQueryFunction<false, false> | undefined
export const sql = ((...args: unknown[]) => {
  if (!client) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is not set")
    }
    client = neon(process.env.DATABASE_URL)
  }
  // Forward tagged-template (or direct) call args to the Neon query function.
  return (client as unknown as (...a: unknown[]) => unknown)(...args)
}) as unknown as NeonQueryFunction<false, false>

const DEFAULT_MEDIAN_SECONDS = 90 // ~1.5 minutes (Kling 3.0 std)

/**
 * Median completion time (seconds) for the most recent completed video generations.
 * Falls back to DEFAULT_MEDIAN_SECONDS if there's no data. Limited to the last 20
 * so the curve adapts quickly when the underlying model changes.
 */
export async function getMedianCompletionTime(): Promise<number> {
  const rows = await sql`
    SELECT EXTRACT(EPOCH FROM (completed_at - created_at)) AS duration
    FROM generations
    WHERE status = 'completed' AND completed_at IS NOT NULL
    ORDER BY created_at DESC
    LIMIT 20
  `
  if (rows.length === 0) return DEFAULT_MEDIAN_SECONDS
  const durations = rows
    .map((r) => Number(r.duration))
    .filter((d) => d > 0)
    .sort((a, b) => a - b)
  if (durations.length === 0) return DEFAULT_MEDIAN_SECONDS
  const mid = Math.floor(durations.length / 2)
  return durations.length % 2 === 0
    ? (durations[mid - 1] + durations[mid]) / 2
    : durations[mid]
}

export interface Generation {
  id: number
  uuid: string
  user_id: string
  video_url: string | null
  source_video_url: string | null
  character_name: string | null
  character_image_url: string | null
  aspect_ratio: "9:16" | "16:9" | "fill"
  source_video_aspect_ratio: "9:16" | "16:9" | "fill"
  status: "uploading" | "processing" | "completed" | "failed" | "cancelled"
  run_id: string | null
  error_message: string | null
  /** Real cost in USD reported by AI Gateway (providerMetadata.gateway.cost). Stored as numeric string. */
  cost_usd: string | null
  created_at: Date
  completed_at: Date | null
}

export async function createGeneration(data: {
  userId: string
  videoUrl: string
  characterName?: string
  characterImageUrl?: string
}) {
  const result = await sql`
    INSERT INTO generations (user_id, video_url, character_name, character_image_url, status)
    VALUES (${data.userId}, ${data.videoUrl}, ${data.characterName || null}, ${data.characterImageUrl || null}, 'processing')
    RETURNING id
  `
  return result[0]?.id
}

// Create a generation record immediately (before upload) with status "uploading"
export async function createPendingGeneration(data: {
  userId: string
  characterName?: string
  characterImageUrl?: string
  aspectRatio?: "9:16" | "16:9" | "fill"
  sourceVideoAspectRatio?: "9:16" | "16:9" | "fill"
}): Promise<{ id: number; uuid: string }> {
  const result = await sql`
    INSERT INTO generations (user_id, character_name, character_image_url, aspect_ratio, source_video_aspect_ratio, status)
    VALUES (${data.userId}, ${data.characterName || null}, ${data.characterImageUrl || null}, ${data.aspectRatio || "fill"}, ${data.sourceVideoAspectRatio || "fill"}, 'uploading')
    RETURNING id, uuid
  `
  return { id: result[0]?.id, uuid: result[0]?.uuid }
}

// Update generation after upload is complete, then start processing
/** True if the generation exists and belongs to the user. Use before any
 *  id-only update so a user can't mutate someone else's generation row. */
export async function userOwnsGeneration(id: number, userId: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM generations WHERE id = ${id} AND user_id = ${userId} LIMIT 1
  `
  return rows.length > 0
}

/**
 * Atomically claim a generation for processing: transitions 'uploading' ->
 * 'processing' for THIS user only if it hasn't been claimed yet. The status
 * guard in the WHERE clause makes this race-free — a duplicate /api/generate
 * call (retry, double-fire, two tabs hitting the same row) gets 0 rows and
 * must NOT start a second workflow (which would double-charge). Returns true
 * only for the caller that won the claim.
 */
export async function claimGenerationForProcessing(
  id: number,
  userId: string,
  videoUrl: string,
  characterImageUrl: string,
): Promise<boolean> {
  const rows = await sql`
    UPDATE generations
    SET source_video_url = ${videoUrl}, character_image_url = ${characterImageUrl}, status = 'processing'
    WHERE id = ${id} AND user_id = ${userId} AND status = 'uploading'
    RETURNING id
  `
  return rows.length > 0
}

/**
 * True if the user already has another generation actively processing (started
 * in the last 15 min — the workflow's max lifetime, so stale rows don't lock
 * the user out). Prevents concurrent generations from different tabs/devices
 * from each starting a paid workflow.
 */
export async function hasActiveProcessingGeneration(userId: string, excludeId: number): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM generations
    WHERE user_id = ${userId} AND id <> ${excludeId} AND status = 'processing'
      AND created_at > NOW() - INTERVAL '15 minutes'
    LIMIT 1
  `
  return rows.length > 0
}

export async function updateGenerationRunId(id: number, runId: string) {
  await sql`
    UPDATE generations
    SET run_id = ${runId}
    WHERE id = ${id}
  `
}

export async function updateGenerationComplete(id: number, videoUrl: string, costUsd?: string | null) {
  await sql`
    UPDATE generations
    SET status = 'completed',
        video_url = ${videoUrl},
        completed_at = NOW(),
        cost_usd = COALESCE(${costUsd ?? null}, cost_usd)
    WHERE id = ${id}
  `
}

export async function updateGenerationFailed(id: number, errorMessage?: string) {
  await sql`
    UPDATE generations 
    SET status = 'failed', completed_at = NOW(), error_message = ${errorMessage || null}
    WHERE id = ${id}
  `
}

export async function getUserGenerations(userId: string): Promise<Generation[]> {
  // Only the columns the client panel renders — this payload is polled every
  // few seconds while a generation is pending, so keep it lean (no user_email,
  // run_id, or other internal fields).
  const result = await sql`
    SELECT id, uuid, video_url, source_video_url, character_name, character_image_url,
           aspect_ratio, source_video_aspect_ratio, status, error_message, cost_usd,
           created_at, completed_at
    FROM generations
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
    LIMIT 50
  `
  return result as Generation[]
}

/** Public lookup by UUID — no user_id filter. For shareable /{uuid} URLs. */
export async function getGenerationByUuid(uuid: string): Promise<Generation | null> {
  const result = await sql`
    SELECT * FROM generations
    WHERE uuid = ${uuid}
    LIMIT 1
  `
  return (result[0] as Generation) ?? null
}

// Reference Images
export interface ReferenceImage {
  id: number
  user_id: string
  name: string
  image_url: string
  sources: Record<string, string> | null
  category: string | null
  created_at: Date
}

export async function createReferenceImage(data: {
  userId: string
  name: string
  imageUrl: string
  sources?: Record<string, string>
}): Promise<number> {
  const result = await sql`
    INSERT INTO reference_images (user_id, name, image_url, sources)
    VALUES (${data.userId}, ${data.name}, ${data.imageUrl}, ${data.sources ? JSON.stringify(data.sources) : null})
    RETURNING id
  `
  return result[0]?.id
}

export async function getUserReferenceImages(userId: string): Promise<ReferenceImage[]> {
  const result = await sql`
    SELECT * FROM reference_images 
    WHERE user_id = ${userId} 
    ORDER BY created_at DESC
  `
  return result as ReferenceImage[]
}

export async function deleteReferenceImage(id: number, userId: string): Promise<boolean> {
  const result = await sql`
    DELETE FROM reference_images 
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING id
  `
  return result.length > 0
}

