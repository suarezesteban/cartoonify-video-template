"use client"

import React from "react"

import { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react"

interface User {
  id: string
  email?: string
  name?: string
  avatar?: string
}

interface AuthContextType {
  user: User | null
  isLoading: boolean
  login: () => void
  logout: () => Promise<void>
  teamId: string | null
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [teamId, setTeamId] = useState<string | null>(null)

  useEffect(() => {
    // The root layout kicks off this fetch in an inline <head> script, so the
    // session is usually in flight (or done) before React hydrates.
    const early = (window as any).__sessionPromise as Promise<any> | undefined
    const sessionPromise = early ?? fetch("/api/auth/session").then((res) => res.json())
    sessionPromise
      .then((data) => {
        setUser(data?.user || null)
        setTeamId(data?.teamId || null)
        setIsLoading(false)
      })
      .catch((err) => {
        console.error("Failed to fetch session:", err)
        setUser(null)
        setIsLoading(false)
      })
  }, [])

  // No login in this template — the "user" is an anonymous per-browser id
  // returned by /api/auth/session. These remain as no-ops so consumers that
  // still reference them keep compiling.
  const login = useCallback(() => {}, [])
  const logout = useCallback(async () => {}, [])

  const value = useMemo(
    () => ({ user, isLoading, login, logout, teamId }),
    [user, isLoading, login, logout, teamId],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
