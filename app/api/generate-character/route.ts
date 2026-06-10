import { type NextRequest, NextResponse } from "next/server"
import { start } from "workflow/api"
import { generateCharacterWorkflow } from "@/workflows/generate-character"
import { getOrCreateAnonId } from "@/lib/anon-id"

export const maxDuration = 120

export async function POST(request: NextRequest) {
  try {
    // No login — just ensure the browser has an anon id (rate-limit anchor).
    await getOrCreateAnonId()

    const { prompt } = await request.json()

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return NextResponse.json(
        { error: "Prompt is required" },
        { status: 400 }
      )
    }

    // Start durable workflow — retries on transient errors automatically.
    // The workflow authenticates to the AI Gateway via AI_GATEWAY_API_KEY.
    const run = await start(generateCharacterWorkflow, [{
      prompt: prompt.trim(),
    }])

    return NextResponse.json({ runId: run.runId })
  } catch (error: unknown) {
    console.error("Generate character error:", error)
    const errorMessage = error instanceof Error ? error.message : String(error)
    return NextResponse.json(
      { error: errorMessage || "Failed to generate character" },
      { status: 500 }
    )
  }
}
