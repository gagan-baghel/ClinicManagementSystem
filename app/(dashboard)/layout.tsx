"use client"

import type React from "react"
import { useState } from "react"
import { usePathname } from "next/navigation"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { Button } from "@/components/ui/button"
import { Menu } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { SystemStatusBanner } from "@/components/system/system-status-banner"

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { user, logout, isLoading } = useAuth()
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const pathname = usePathname()

  // Get current view from pathname
  const getCurrentView = () => {
    const path = pathname.split("/")[1] || "dashboard"
    return path
  }

  if (isLoading) {
    return <div className="flex h-screen items-center justify-center">Loading...</div>
  }

  if (!user) {
    return null // AuthContext will handle redirect
  }

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar - Always visible on desktop */}
      <div className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0">
        <AppSidebar
          user={user}
          activeView={getCurrentView()}
          onLogout={logout}
          isMobile={false}
          isOpen={true}
          onClose={() => { }}
        />
      </div>

      {/* Mobile Sidebar Overlay */}
      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="fixed inset-0 bg-black bg-opacity-50" onClick={() => setIsMobileSidebarOpen(false)} />
          <div className="fixed inset-y-0 left-0 w-64 bg-card">
            <AppSidebar
              user={user}
              activeView={getCurrentView()}
              onLogout={logout}
              isMobile={true}
              isOpen={isMobileSidebarOpen}
              onClose={() => setIsMobileSidebarOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-col flex-1 md:ml-64">
        {/* Header */}
        <header className="bg-card border-b border-border px-4 py-3 md:px-6">
          <div className="flex items-center gap-4">
            {/* Mobile Menu Button */}
            <Button variant="ghost" size="sm" className="md:hidden" onClick={() => setIsMobileSidebarOpen(true)}>
              <Menu className="h-5 w-5" />
            </Button>

            <div className="flex-1">
              <h1 className="text-xl font-semibold capitalize text-foreground">{getCurrentView().replace("-", " ")}</h1>
            </div>

            <div className="text-sm text-muted-foreground">
              <span className="hidden sm:inline">Welcome, </span>
              <span className="font-medium">{user.name}</span>
              <span className="hidden sm:inline text-xs text-muted-foreground ml-2 capitalize">({user.role})</span>
            </div>
          </div>
        </header>
        <SystemStatusBanner />

        {/* Main Content */}
        <main className="flex-1 p-4 md:p-6 bg-background overflow-x-hidden">{children}</main>
      </div>
    </div>
  )
}
