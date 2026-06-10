import { type NextRequest, NextResponse } from "next/server"
import { start } from "workflow/api"
import { generateVideoWorkflow } from "@/workflows/generate-video"
import { createGeneration, updateGenerationRunId, userOwnsGeneration, claimGenerationForProcessing, hasActiveProcessingGeneration } from "@/lib/db"
import { toWorkflowErrorObject } from "@/lib/workflow-errors"
import { getOrCreateAnonId } from "@/lib/anon-id"
import { isVercelBlobUrl } from "@/lib/utils"

export async function POST(request: NextRequest) {
  try {
    // No login: scope this generation to the anonymous browser id.
    const userId = await getOrCreateAnonId()

    const body = await request.json()
    const { generationId: existingGenerationId, videoUrl, characterImageUrl, characterName, sourceVideoAspectRatio } = body

    if (!videoUrl || !characterImageUrl) {
      return NextResponse.json(
        { error: "Video URL and character image URL are required" },
        { status: 400 }
      )
    }

    // Only accept our own Blob URLs — these are fed to Cloudinary and the
    // generation provider, so reject arbitrary attacker-controlled URLs.
    if (!isVercelBlobUrl(videoUrl) || !isVercelBlobUrl(characterImageUrl)) {
      return NextResponse.json(
        { error: "Invalid video or character image URL" },
        { status: 400 }
      )
    }

    // Reject if this browser already has a generation actively processing —
    // stops concurrent tabs from each starting a workflow.
    if (await hasActiveProcessingGeneration(userId, Number(existingGenerationId) || -1)) {
      return NextResponse.json(
        {
          error: { kind: "generation_in_progress", message: "You already have a video generating. Wait for it to finish." },
        },
        { status: 409 }
      )
    }

    let generationId = existingGenerationId

    if (existingGenerationId) {
      // Ownership check: never let a user resume/overwrite another user's row.
      if (!(await userOwnsGeneration(Number(existingGenerationId), userId))) {
        return NextResponse.json({ error: "Generation not found" }, { status: 404 })
      }
      // Atomically claim the row (uploading -> processing). If we don't win the
      // claim, a prior/duplicate request already started it — return success
      // WITHOUT starting a second workflow (idempotent; no double charge).
      const claimed = await claimGenerationForProcessing(
        Number(existingGenerationId),
        userId,
        videoUrl,
        characterImageUrl,
      )
      if (!claimed) {
        return NextResponse.json({
          success: true,
          generationId,
          message: "Video generation already in progress",
        })
      }
    } else {
      generationId = await createGeneration({
        userId,
        videoUrl,
        characterName: characterName || undefined,
        characterImageUrl,
      })

      if (!generationId) {
        return NextResponse.json(
          { error: "Failed to create generation record" },
          { status: 500 }
        )
      }
    }

    // Start the durable workflow via the Workflow SDK
    // Each step runs on its own request, avoiding the 5-minute serverless timeout
    // The .well-known/workflow/v1/step route has maxDuration=800 via vercel.json
    const run = await start(generateVideoWorkflow, [{
      generationId,
      videoUrl,
      characterImageUrl,
      characterName: characterName || undefined,
      sourceVideoUrl: videoUrl,
      sourceVideoAspectRatio: sourceVideoAspectRatio || "fill",
    }])

    // Store the workflow run ID so the UI can track progress
    await updateGenerationRunId(generationId, run.runId)

    console.log(`[Generate] Started workflow run ${run.runId} for generation ${generationId}`)

    return NextResponse.json({
      success: true,
      generationId,
      runId: run.runId,
      message: "Video generation workflow started",
    })
  } catch (error) {
    console.error("Generate error:", error)
    const message = error instanceof Error ? error.message : "Failed to start video generation"
    return NextResponse.json(
      { error: toWorkflowErrorObject(message) },
      { status: 500 }
    )
  }
}
