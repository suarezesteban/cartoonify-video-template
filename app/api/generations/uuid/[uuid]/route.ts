import { NextResponse } from "next/server"
import { getGenerationByUuid } from "@/lib/db"
import { toWorkflowErrorObject } from "@/lib/workflow-errors"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Public single-generation lookup for the shareable /{uuid} page. Returns only
// public-safe fields (no user_id / user_email / run_id) — same exposure as the
// page itself. One-row query instead of the authenticated 50-row list.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ uuid: string }> }
) {
  try {
    const { uuid } = await params
    if (!UUID_RE.test(uuid)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 })
    }

    const gen = await getGenerationByUuid(uuid)
    if (!gen) {
      return NextResponse.json({ generation: null }, { status: 404 })
    }

    const isTerminal = gen.status === "completed" || gen.status === "failed" || gen.status === "cancelled"

    return NextResponse.json(
      {
        generation: {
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
          error: gen.error_message != null ? toWorkflowErrorObject(gen.error_message) : null,
          cost_usd: gen.cost_usd,
          created_at: gen.created_at,
          completed_at: gen.completed_at,
        },
      },
      {
        headers: {
          // Terminal states never change — let the CDN absorb repeat views of
          // shared links. Pending states must stay fresh for polling.
          "Cache-Control": isTerminal
            ? "public, s-maxage=300, stale-while-revalidate=600"
            : "no-store",
        },
      }
    )
  } catch (error) {
    console.error("Failed to fetch generation by uuid:", error)
    return NextResponse.json({ error: "Failed to fetch generation" }, { status: 500 })
  }
}
