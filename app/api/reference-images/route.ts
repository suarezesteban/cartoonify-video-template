import { type NextRequest, NextResponse } from "next/server"
import { createReferenceImage, getUserReferenceImages } from "@/lib/db"
import { getOrCreateAnonId } from "@/lib/anon-id"

export async function GET() {
  try {
    const userId = await getOrCreateAnonId()

    const images = await getUserReferenceImages(userId)
    return NextResponse.json({ images })
  } catch (error) {
    console.error("Error fetching reference images:", error)
    return NextResponse.json({ error: "Failed to fetch images" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getOrCreateAnonId()

    const { name, imageUrl, sources } = await request.json()

    if (!name || !imageUrl) {
      return NextResponse.json({ error: "Name and image URL are required" }, { status: 400 })
    }

    const id = await createReferenceImage({
      userId,
      name,
      imageUrl,
      sources,
    })

    return NextResponse.json({ id, name, imageUrl, sources })
  } catch (error) {
    console.error("Error creating reference image:", error)
    return NextResponse.json({ error: "Failed to create image" }, { status: 500 })
  }
}
