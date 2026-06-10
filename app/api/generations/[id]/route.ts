import { NextResponse } from "next/server"
import { getOrCreateAnonId } from "@/lib/anon-id"
import { sql, updateGenerationFailed } from "@/lib/db"

// Update generation status (e.g., mark as failed)
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getOrCreateAnonId()

    const { id } = await params
    const generationId = parseInt(id, 10)

    if (isNaN(generationId)) {
      return NextResponse.json({ error: "Invalid generation ID" }, { status: 400 })
    }

    const { status, errorMessage } = await request.json()

    // This route only transitions a generation to "failed".
    if (status !== "failed") {
      return NextResponse.json({ error: "Unsupported status" }, { status: 400 })
    }

    // Verify ownership first
    const ownership = await sql`
      SELECT id FROM generations
      WHERE id = ${generationId} AND user_id = ${userId}
    `

    if (ownership.length === 0) {
      return NextResponse.json({ error: "Generation not found" }, { status: 404 })
    }

    if (status === "failed") {
      await updateGenerationFailed(generationId, errorMessage)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Failed to update generation:", error)
    return NextResponse.json(
      { error: "Failed to update generation" },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getOrCreateAnonId()

    const { id } = await params
    const generationId = parseInt(id, 10)

    if (isNaN(generationId)) {
      return NextResponse.json({ error: "Invalid generation ID" }, { status: 400 })
    }

    // Delete the generation (this browser can only delete its own)
    const result = await sql`
      DELETE FROM generations
      WHERE id = ${generationId}
        AND user_id = ${userId}
      RETURNING id
    `

    if (result.length === 0) {
      return NextResponse.json(
        { error: "Generation not found" },
        { status: 404 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Failed to cancel generation:", error)
    return NextResponse.json(
      { error: "Failed to cancel generation" },
      { status: 500 }
    )
  }
}
