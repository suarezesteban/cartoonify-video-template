"use client"

import { GenerationsPanel } from "@/components/generations-panel"

// No login in this template — the sidebar just shows this browser's recent
// generations (scoped by the anonymous cookie set in /api/auth/session).
export function SidebarStrip() {
  return (
    <>
      {/* Desktop: vertical sidebar on the right */}
      <div className="hidden h-full w-[72px] shrink-0 flex-col items-center border-l border-neutral-200 bg-white py-3 md:flex">
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-2">
          <GenerationsPanel variant="sidebar" />
        </div>
      </div>

      {/* Mobile: horizontal bar at the bottom */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white/95 backdrop-blur-sm md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="flex items-center gap-3 px-4 pb-2 pt-3">
          <div className="relative min-w-0 flex-1">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <GenerationsPanel variant="compact" />
            </div>
            <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent" />
          </div>
        </div>
      </div>
    </>
  )
}
