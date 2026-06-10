import { getMedianCompletionTime } from "@/lib/db"

export async function GET() {
  const medianDurationSeconds = await getMedianCompletionTime()

  return Response.json(
    { medianDurationSeconds },
    // s-maxage lets the CDN serve this without invoking the function;
    // max-age alone only caches in the browser
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=3600" } },
  )
}
