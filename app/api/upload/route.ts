import { handleUpload, type HandleUploadBody } from "@vercel/blob/client"
import { type NextRequest, NextResponse } from "next/server"
import { getOrCreateAnonId } from "@/lib/anon-id"

// 200 MB ceiling — generous for a phone recording, but bounds abuse and
// runaway storage costs.
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024

export async function POST(request: NextRequest) {
  const body = (await request.json()) as HandleUploadBody

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => {
        // Ensure the browser has an anon id before minting an upload token,
        // and constrain size + content type to bound abuse of the Blob store.
        await getOrCreateAnonId()
        // Allow video and image uploads
        // Include various video formats for cross-browser compatibility
        return {
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          allowedContentTypes: [
            "video/webm",
            "video/mp4",
            "video/quicktime",
            "video/x-m4v",
            "video/mpeg",
            "video/3gpp",
            "video/3gpp2",
            "application/octet-stream", // Fallback for unknown video types
            "image/jpeg",
            "image/png",
            "image/webp",
          ],
          addRandomSuffix: true,
        }
      },
      onUploadCompleted: async ({ blob }) => {
        const isImage = blob.contentType?.startsWith("image/")
        const fileType = isImage ? "Image" : "Video"
        console.log(`[v0] ${fileType} uploaded: ${blob.pathname}, contentType: ${blob.contentType}`)
      },
    })

    return NextResponse.json(jsonResponse)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
