import { NextResponse } from "next/server"
import { getOrCreateAnonId } from "@/lib/anon-id"

export const dynamic = "force-dynamic"

// No login: this endpoint just mints/returns the anonymous browser id. It runs
// on every page load (the root layout prefetches it), which guarantees the
// anon cookie exists before any other request. The response shape matches what
// AuthProvider expects so the client stays unchanged.
export async function GET() {
  const id = await getOrCreateAnonId()
  return NextResponse.json({
    user: { id, email: undefined, name: "", avatar: undefined },
    teamId: null,
  })
}
