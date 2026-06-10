import { experimental_generateVideo as generateVideo, createGateway } from "ai"
import { Agent } from "undici"
import { put } from "@vercel/blob"
import { FatalError, RetryableError } from "workflow"
import { buildMp4ConversionUrl, prepareCompositeDownload } from "@/lib/cloudinary"
import {
  updateGenerationRunId,
  updateGenerationComplete,
  updateGenerationFailed,
} from "@/lib/db"

/**
 * Input for the video generation workflow
 */
export interface GenerateVideoInput {
  generationId: number
  videoUrl: string
  characterImageUrl: string
  characterName?: string
  // Optional: only used to send a completion email (see sendCompletionEmail).
  // This template has no login, so these are unset unless you wire up an email
  // input yourself.
  userName?: string
  userEmail?: string
  sourceVideoUrl?: string
  sourceVideoAspectRatio?: "9:16" | "16:9" | "fill"
}

type ProviderErrorPayload = {
  kind: "provider_error"
  provider: "kling"
  model: string
  code: string
  summary: string
  details: string
}

const PROVIDER_ERROR_PREFIX = "WF_PROVIDER_ERROR::"

async function serializeUnknownError(error: unknown): Promise<string> {
  if (error instanceof Error) {
    return error.stack ?? error.message
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "then" in error &&
    typeof (error as { then?: unknown }).then === "function"
  ) {
    try {
      const resolved = await (error as Promise<unknown>)
      return `Promise rejection: ${await serializeUnknownError(resolved)}`
    } catch (promiseError) {
      return `Promise rejection: ${await serializeUnknownError(promiseError)}`
    }
  }

  if (typeof error === "string") {
    return error
  }

  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}

function buildProviderErrorPayload(details: string): ProviderErrorPayload {
  // Map known failures to a clear, actionable, user-facing summary. `details`
  // (full technical error) is kept for logs/debugging, not shown to the user.
  // Ordered most-specific first. `d` is lowercased for matching.
  const d = details.toLowerCase()
  let code = "PROVIDER_ERROR"
  let summary = "Video generation failed. Please try again."

  if (/duration.*less than/i.test(details) || d.includes("too short")) {
    code = "VIDEO_TOO_SHORT"
    summary = "Your recording is too short — record at least 4 seconds and try again."
  } else if (/no face|face.*not|detect.*face|facial|no human/.test(d)) {
    code = "NO_FACE"
    summary = "We couldn't detect a clear face in your recording. Try again with your face centered and well-lit."
  } else if (/moderat|sensitive|nsfw|policy|violat|risk control|flagged|blocked/.test(d)) {
    code = "CONTENT_FLAGGED"
    summary = "Your recording or character was flagged by content moderation. Try a different one."
  } else if (/rate.?limit|429|too many requests/.test(d)) {
    code = "RATE_LIMITED"
    summary = "Too many requests right now. Wait a moment and try again."
  } else if (/timeout|timed out|etimedout|deadline/.test(d)) {
    code = "TIMEOUT"
    summary = "The video took too long to generate. Try a shorter clip and try again."
  } else if (/sse stream|no data event|gatewayresponseerror|gateway request failed|stream ended|econnreset|socket hang up|fetch failed/.test(d)) {
    code = "PROVIDER_UNAVAILABLE"
    summary = "The AI provider didn't respond. Please try again in a moment."
  } else if (/gatewayinternalservererror|internal server error|\b50[0-9]\b/.test(d)) {
    code = "PROVIDER_5XX"
    summary = "The AI provider had a temporary error. Please try again."
  } else if (/insufficient|balance|credit|payment required|402/.test(d)) {
    code = "INSUFFICIENT_CREDITS"
    summary = "Generation failed due to insufficient AI Gateway credits."
  }

  return {
    kind: "provider_error",
    provider: "kling",
    model: "klingai/kling-v3.0-motion-control",
    code,
    summary,
    details,
  }
}

/**
 * Durable workflow for video generation using AI SDK + AI Gateway
 * 
 * Flow:
 * 1. Workflow calls generateVideo via AI SDK with KlingAI motion control
 * 2. AI SDK handles polling internally until video is ready
 * 3. Workflow saves the resulting video to Vercel Blob
 * 4. Workflow updates the database and sends email notification
 * 
 * No webhook needed - AI SDK handles the entire generation lifecycle.
 */
export async function generateVideoWorkflow(input: GenerateVideoInput) {
  "use workflow"

  const { generationId, videoUrl, characterImageUrl, characterName, userName, userEmail, sourceVideoUrl, sourceVideoAspectRatio } = input

  const workflowStartTime = Date.now()
  console.log(`[Workflow] [${new Date().toISOString()}] Starting generation ${generationId} via AI Gateway`)

  // Generate video AND save to blob in a single step
  // This avoids serializing large video bytes between steps
  let blobUrl: string
  let gatewayCostUsd: string | null = null
  try {
    const generateStartTime = Date.now()
    const out = await generateAndSaveVideo(generationId, videoUrl, characterImageUrl)
    blobUrl = out.blobUrl
    gatewayCostUsd = out.costUsd
    const generateTime = Date.now() - generateStartTime
    console.log(`[Workflow] [${new Date().toISOString()}] Video generated and saved in ${generateTime}ms (${(generateTime / 1000).toFixed(1)}s), cost=${gatewayCostUsd ?? "n/a"}`)
  } catch (genError) {
    console.error(`[Workflow] [${new Date().toISOString()}] Video generation failed:`, genError)
    const errorMessage = genError instanceof Error ? genError.message : String(genError)
    await markGenerationFailed(generationId, errorMessage)
    return { success: false, error: errorMessage }
  }

  // Update database
  const dbStartTime = Date.now()
  await markGenerationComplete(generationId, blobUrl, gatewayCostUsd)
  console.log(`[Workflow] [${new Date().toISOString()}] markGenerationComplete took ${Date.now() - dbStartTime}ms`)

  // Send email notification
  if (userEmail) {
    const emailStartTime = Date.now()
    await sendCompletionEmail(userEmail, blobUrl, characterName, userName)
    console.log(`[Workflow] [${new Date().toISOString()}] sendCompletionEmail took ${Date.now() - emailStartTime}ms`)
  }

  // Pre-generate composite downloads (watermark + PiP) via Cloudinary eager async
  // Non-critical: if it fails, the prewarm hook on the client will handle it
  try {
    await prepareDownload(blobUrl, sourceVideoUrl || videoUrl, sourceVideoAspectRatio || "fill")
    console.log(`[Workflow] [${new Date().toISOString()}] prepareDownload completed`)
  } catch (prepErr) {
    console.warn(`[Workflow] [${new Date().toISOString()}] prepareDownload failed (non-critical):`, prepErr)
  }

  const totalTime = Date.now() - workflowStartTime
  console.log(`[Workflow] [${new Date().toISOString()}] Generation ${generationId} completed: ${blobUrl}`)
  console.log(`[Workflow] [TIMING SUMMARY] Total: ${totalTime}ms (${(totalTime / 1000).toFixed(1)}s)`)
  return { success: true, videoUrl: blobUrl }
}

// ============================================
// STEP FUNCTIONS (have full Node.js access)
// ============================================

async function generateAndSaveVideo(
  generationId: number,
  videoUrl: string,
  characterImageUrl: string,
): Promise<{ blobUrl: string; costUsd: string | null }> {
  "use step"

  const stepStartTime = Date.now()
  console.log(`[Workflow Step] [${new Date().toISOString()}] generateAndSaveVideo starting...`)

  // Convert raw video (webm/mov) to MP4 via Cloudinary fetch transformation
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME
  let klingVideoUrl = videoUrl
  if (cloudName) {
    try {
      const mp4Url = buildMp4ConversionUrl(videoUrl, cloudName)
      console.log(`[Workflow Step] [${new Date().toISOString()}] Pre-warming Cloudinary MP4 URL: ${mp4Url}`)
      const warmup = await fetch(mp4Url, { method: "HEAD", signal: AbortSignal.timeout(15000) })
      if (warmup.ok) {
        klingVideoUrl = mp4Url
        const contentType = warmup.headers.get("content-type")
        const contentLength = warmup.headers.get("content-length")
        const sizeMB = contentLength ? (parseInt(contentLength) / 1024 / 1024).toFixed(2) : "unknown"
        const duration = warmup.headers.get("x-cld-meta-duration") || warmup.headers.get("duration")
        console.log(`[Workflow Step] [${new Date().toISOString()}] Cloudinary MP4 ready: type=${contentType}, size=${sizeMB}MB, duration=${duration || "unknown"}`)
      } else {
        console.warn(`[Workflow Step] [${new Date().toISOString()}] Cloudinary pre-warm failed (${warmup.status}), falling back to original URL`)
      }
    } catch (cloudinaryErr) {
      console.warn(`[Workflow Step] [${new Date().toISOString()}] Cloudinary conversion failed, falling back to original URL:`, cloudinaryErr)
    }
  } else {
    console.warn(`[Workflow Step] [${new Date().toISOString()}] CLOUDINARY_CLOUD_NAME not set, skipping MP4 conversion`)
  }

  // Create a NEW Agent instance on each request (per official Vercel docs)
  // This ensures fresh connections without any stale state. The gateway is
  // authenticated with the deployer-owned AI_GATEWAY_API_KEY.
  const gateway = createGateway({
    apiKey: process.env.AI_GATEWAY_API_KEY,
    fetch: (url, init) => {
      const agent = new Agent({
        headersTimeout: 15 * 60 * 1000, // 15 minutes
        bodyTimeout: 15 * 60 * 1000, // 15 minutes
      })
      console.log(`[Workflow Step] [${new Date().toISOString()}] Creating new Agent for request to ${url}`)

      return fetch(url, {
        ...init,
        dispatcher: agent,
      } as RequestInit)
    },
  })

  console.log(`[Workflow Step] [${new Date().toISOString()}] Gateway created (+${Date.now() - stepStartTime}ms)`)
  console.log(`[Workflow Step] [${new Date().toISOString()}] Input: characterImageUrl=${characterImageUrl}, videoUrl=${klingVideoUrl}`)

  // Update run ID with a placeholder so UI knows it's processing
  await updateGenerationRunId(generationId, `ai-gateway-${generationId}`)

  // Generate video using AI SDK with KlingAI motion control
  console.log(`[Workflow Step] [${new Date().toISOString()}] Calling experimental_generateVideo with klingai/kling-v3.0-motion-control...`)

  const generateStart = Date.now()
  let result: Awaited<ReturnType<typeof generateVideo>>
  try {
    console.log(`[Workflow Step] [${new Date().toISOString()}] Starting generateVideo call at ${generateStart}...`)
    result = await generateVideo({
      model: gateway.video("klingai/kling-v3.0-motion-control"),
      prompt: {
        image: characterImageUrl,
      },
      providerOptions: {
        klingai: {
          videoUrl: klingVideoUrl,
          characterOrientation: "video" as const,
          mode: "std" as const,
          pollIntervalMs: 5_000,
          pollTimeoutMs: 14 * 60 * 1000, // 14 minutes
        },
      },
    })
  } catch (error) {
    const elapsedMs = Date.now() - generateStart
    console.error(`[Workflow Step] [${new Date().toISOString()}] generateVideo FAILED after ${elapsedMs}ms (${(elapsedMs / 1000).toFixed(1)}s)`)
    console.error(`[Workflow Step] Error type: ${error?.constructor?.name}`)
    console.error(`[Workflow Step] Error message: ${error instanceof Error ? error.message : String(error)}`)

    // Log detailed error information
    if (error && typeof error === "object") {
      if ("cause" in error) {
        console.error(`[Workflow Step] Error cause:`, (error as { cause: unknown }).cause)
      }
      if ("statusCode" in error) {
        console.error(`[Workflow Step] Status code: ${(error as { statusCode: unknown }).statusCode}`)
      }
      if ("url" in error) {
        console.error(`[Workflow Step] Request URL: ${(error as { url: unknown }).url}`)
      }
      if ("requestBodyValues" in error) {
        console.error(`[Workflow Step] Request body:`, (error as { requestBodyValues: unknown }).requestBodyValues)
      }
    }

    const details = await serializeUnknownError(error)
    console.error(`[Workflow Step] Serialized error details: ${details.substring(0, 500)}...`)

    const payload = buildProviderErrorPayload(details)
    console.error(`[Workflow Step] Error payload:`, payload)

    // Determine if this is a transient error (worth retrying) or an input error (not worth retrying)
    const errorMsg = error instanceof Error ? error.message : String(error)

    // A rejected key won't recover by retrying — fail fast with an actionable
    // message instead of burning the retry budget on 401s.
    if (errorMsg.includes("401") || errorMsg.includes("403") || /unauthori[sz]ed/i.test(errorMsg)) {
      throw new FatalError("AI Gateway rejected the request — check AI_GATEWAY_API_KEY.")
    }

    const isInputError =
      /duration.*less than/i.test(errorMsg) ||
      /invalid.*image/i.test(errorMsg) ||
      /invalid.*video/i.test(errorMsg) ||
      /unsupported.*format/i.test(errorMsg) ||
      /too (short|small|large|long)/i.test(errorMsg)

    if (isInputError) {
      // Input errors won't be fixed by retrying — fail immediately
      throw new FatalError(`${PROVIDER_ERROR_PREFIX}${JSON.stringify(payload)}`)
    }

    // Transient errors (500, timeout, rate limit) — explicit retry with backoff
    throw new RetryableError(`${PROVIDER_ERROR_PREFIX}${JSON.stringify(payload)}`, {
      retryAfter: "30s",
    })
  }

  const generateTime = Date.now() - generateStart
  console.log(`[Workflow Step] [${new Date().toISOString()}] generateVideo completed in ${generateTime}ms (${(generateTime / 1000).toFixed(1)}s)`)
  console.log(`[Workflow Step] [${new Date().toISOString()}] Generated ${result.videos.length} video(s)`)

  if (result.videos.length === 0) {
    throw new Error("No videos were generated")
  }

  // Save video bytes directly to Vercel Blob (avoid serializing large bytes between steps)
  const videoBytes = result.videos[0].uint8Array
  console.log(`[Workflow Step] [${new Date().toISOString()}] Video size: ${videoBytes.length} bytes, saving to Blob...`)

  const { url: blobUrl } = await put(`generations/${generationId}-${Date.now()}.mp4`, Buffer.from(videoBytes), {
    access: "public",
    contentType: "video/mp4",
  })

  // Real cost reported by AI Gateway (string USD, e.g. "0.21")
  const gatewayMeta = (result.providerMetadata as { gateway?: { cost?: string } } | undefined)?.gateway
  const costUsd = typeof gatewayMeta?.cost === "string" ? gatewayMeta.cost : null
  console.log(`[Workflow Step] [${new Date().toISOString()}] Gateway cost: ${costUsd ?? "n/a"}`)

  console.log(`[Workflow Step] [${new Date().toISOString()}] Saved to blob: ${blobUrl}, total step time: ${Date.now() - stepStartTime}ms`)
  return { blobUrl, costUsd }
}

async function markGenerationComplete(generationId: number, videoUrl: string, costUsd: string | null): Promise<void> {
  "use step"

  await updateGenerationComplete(generationId, videoUrl, costUsd)
  console.log(`[Workflow Step] Marked generation ${generationId} as complete (cost=${costUsd ?? "n/a"})`)
}

async function markGenerationFailed(generationId: number, error: string): Promise<void> {
  "use step"

  await updateGenerationFailed(generationId, error)
  console.log(`[Workflow Step] Marked generation ${generationId} as failed: ${error}`)
}

async function prepareDownload(
  resultVideoUrl: string,
  sourceVideoUrl: string,
  sourceVideoAspectRatio: "9:16" | "16:9" | "fill",
): Promise<void> {
  "use step"

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME
  const apiKey = process.env.CLOUDINARY_API_KEY
  const apiSecret = process.env.CLOUDINARY_API_SECRET
  if (!cloudName || !apiKey || !apiSecret) {
    console.warn("[Workflow Step] Cloudinary credentials not configured, skipping download preparation")
    return
  }

  await prepareCompositeDownload({
    mainVideoUrl: resultVideoUrl,
    sourceVideoUrl,
    sourceVideoAspectRatio,
    cloudName,
    apiKey,
    apiSecret,
  })
  console.log(`[Workflow Step] Download preparation triggered for ${resultVideoUrl}`)
}

async function sendCompletionEmail(email: string, videoUrl: string, characterName?: string, userName?: string): Promise<void> {
  "use step"

  const { Resend } = await import("resend")

  // Email is fully optional: skipped unless BOTH a Resend key and a verified
  // from-address are configured.
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    console.warn("[Workflow Step] RESEND_API_KEY/EMAIL_FROM not set — skipping completion email")
    return
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    const from = process.env.EMAIL_FROM
    // Derive the bare address from "Name <addr>" for List-Unsubscribe.
    const fromAddr = from.match(/<([^>]+)>/)?.[1] || from
    const appName = from.match(/^([^<]+?)\s*</)?.[1]?.trim() || "Cartoonify"
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "")
    const firstName = userName?.split(" ")[0] || ""
    const greeting = firstName ? `Hey ${firstName}!` : "Hey!"
    const link = (href: string, text: string) =>
      `<a href="${href}" style="color:#000000;text-decoration:underline;">${text}</a>`

    const { data, error } = await resend.emails.send({
      from,
      to: email,
      subject: `Your cartoon video is ready!`,
      headers: {
        "List-Unsubscribe": `<mailto:${fromAddr}?subject=unsubscribe>`,
      },
      text: [
        greeting,
        "",
        `Your ${characterName ? `${characterName} ` : ""}cartoonify video is ready.`,
        "",
        appUrl ? `Watch it: ${appUrl}` : "",
        "",
        "How it's made",
        "Your recording is captured in the browser and a Vercel Workflow orchestrates the rest: the character is generated with Grok through the AI SDK and AI Gateway, then Kling Motion Control transfers your motion onto it. Durable, end to end, on Vercel.",
      ].filter(Boolean).join("\n"),
      html: `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f5f5f5;padding:40px 20px;">
    <tr><td align="center">
      <table width="520" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:16px;overflow:hidden;">
        <!-- Header -->
        <tr><td style="background-color:#000000;padding:32px 40px;text-align:center;">
          <span style="color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.3px;">${appName}</span>
        </td></tr>
        <!-- Body -->
        <tr><td style="padding:40px 40px 8px;">
          <p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#000000;">
            ${greeting}
          </p>
          <p style="margin:0 0 24px;font-size:16px;line-height:1.5;color:#000000;">
            Your ${characterName ? `<strong>${characterName}</strong> ` : ""}cartoonify video is ready.
          </p>
          ${appUrl ? `<table width="100%" cellpadding="0" cellspacing="0">
            <tr><td align="center" style="padding:8px 0 28px;">
              <a href="${appUrl}" style="display:inline-block;background-color:#000000;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:14px 32px;border-radius:10px;">
                View your video
              </a>
            </td></tr>
          </table>` : ""}
        </td></tr>
        <!-- How it's made -->
        <tr><td style="padding:24px 40px 32px;border-top:1px solid #f0f0f0;">
          <p style="margin:0 0 10px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.4px;color:#000000;">How it's made</p>
          <p style="margin:0;font-size:14px;line-height:1.6;color:#555555;">
            Your recording is captured in the browser and a ${link("https://vercel.com/docs/workflow", "Vercel Workflow")} orchestrates the rest: the character is generated with ${link("https://x.ai", "Grok")} through the ${link("https://sdk.vercel.ai", "AI SDK")} and ${link("https://vercel.com/ai-gateway", "AI Gateway")}, then ${link("https://klingai.com", "Kling Motion Control")} transfers your motion onto it — durable, end&#8209;to&#8209;end, on Vercel.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim(),
    })

    // Resend returns errors in the response, it doesn't throw — check it,
    // otherwise a failed send (e.g. unverified sender domain) looks like success.
    if (error) {
      console.error("[Workflow Step] Resend failed to send email:", JSON.stringify(error))
    } else {
      console.log(`[Workflow Step] Email sent to ${email} (id: ${data?.id ?? "unknown"})`)
    }
  } catch (error) {
    console.error("[Workflow Step] Failed to send email:", error)
  }
}
