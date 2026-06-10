import { NextResponse } from "next/server"
import { getUserGenerations, createPendingGeneration } from "@/lib/db"
import { getOrCreateAnonId } from "@/lib/anon-id"
import { toWorkflowErrorObject } from "@/lib/workflow-errors"

export async function GET() {
  try {
    const userId = await getOrCreateAnonId()

    const generations = await getUserGenerations(userId)
    const generationsWithStructuredErrors = generations.map((generation) => ({
      ...generation,
      error:
        generation.error_message != null
          ? toWorkflowErrorObject(generation.error_message)
          : null,
    }))

    return NextResponse.json({ generations: generationsWithStructuredErrors }, {
      headers: {
        'Cache-Control': 'private, max-age=0, stale-while-revalidate=10',
      }
    })
  } catch (error) {
    console.error("Failed to fetch generations:", error)
    return NextResponse.json(
      { error: "Failed to fetch generations" },
      { status: 500 }
    )
  }
}

// Create a pending generation (before upload starts)
export async function POST(request: Request) {
  try {
    const userId = await getOrCreateAnonId()

    const { characterName, characterImageUrl, aspectRatio, sourceVideoAspectRatio } = await request.json()

    const ALLOWED_RATIOS = ["9:16", "16:9", "fill"]
    if (
      (aspectRatio && !ALLOWED_RATIOS.includes(aspectRatio)) ||
      (sourceVideoAspectRatio && !ALLOWED_RATIOS.includes(sourceVideoAspectRatio))
    ) {
      return NextResponse.json({ error: "Invalid aspect ratio" }, { status: 400 })
    }

    const { id: generationId, uuid } = await createPendingGeneration({
      userId,
      characterName,
      characterImageUrl,
      aspectRatio: aspectRatio || "fill",
      sourceVideoAspectRatio: sourceVideoAspectRatio || "fill",
    })

    return NextResponse.json({ generationId, uuid })
  } catch (error) {
    console.error("Failed to create pending generation:", error)
    return NextResponse.json(
      { error: "Failed to create generation" },
      { status: 500 }
    )
  }
}
