import { type NextRequest, NextResponse } from "next/server"
import { deleteReferenceImage } from "@/lib/db"
import { getOrCreateAnonId } from "@/lib/anon-id"

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getOrCreateAnonId()

    const { id } = await params
    const imageId = parseInt(id, 10)

    if (isNaN(imageId)) {
      return NextResponse.json({ error: "Invalid image ID" }, { status: 400 })
    }

    const deleted = await deleteReferenceImage(imageId, userId)

    if (!deleted) {
      return NextResponse.json({ error: "Image not found" }, { status: 404 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting reference image:", error)
    return NextResponse.json({ error: "Failed to delete image" }, { status: 500 })
  }
}
