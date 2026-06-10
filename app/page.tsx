"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { WelcomePage } from "@/components/welcome-page"

export default function Home() {
  const router = useRouter()

  // Prefetch the next step — navigation happens via router.push (no <Link>),
  // so the route chunk wouldn't be prefetched otherwise
  useEffect(() => {
    router.prefetch("/pick")
  }, [router])

  return <WelcomePage onStart={() => router.push("/pick")} />
}
