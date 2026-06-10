"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { CharacterSelection } from "@/components/character-selection"
import { useCharacters } from "@/hooks/use-characters"
import { useAuth } from "@/components/auth-provider"
import type { AspectRatio } from "@/lib/utils"

export default function PickPage() {
  const router = useRouter()

  // Prefetch the next step — navigation happens via router.push (no <Link>),
  // so the route chunk wouldn't be prefetched otherwise
  useEffect(() => {
    router.prefetch("/record")
  }, [router])
  const { user, isLoading: authLoading } = useAuth()
  const {
    selectedCharacter,
    setSelectedCharacter,
    addCustomCharacter,
    deleteCustomCharacter,
    allCharacters,
  } = useCharacters({ user, authLoading })

  return (
    <CharacterSelection
      selectedId={selectedCharacter}
      onSelect={setSelectedCharacter}
      onNext={(aspectRatio: AspectRatio) => {
        if (selectedCharacter) {
          router.push(`/record?char=${selectedCharacter}&ar=${encodeURIComponent(aspectRatio)}`)
        }
      }}
      onHome={() => router.push("/")}
      allCharacters={allCharacters}
      onAddCustom={addCustomCharacter}
      onDeleteCustom={deleteCustomCharacter}
    />
  )
}
