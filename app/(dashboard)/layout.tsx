"use client"

import type React from "react"
import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { Button } from "@/components/ui/button"
import { Menu } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { SystemStatusBanner } from "@/components/system/system-status-banner"
import { MENU_ITEMS } from "@/config/roles"
import { cn } from "@/lib/utils"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { BrandBadge } from "@/components/layout/brand-badge"
import { brandConfig } from "@/config/brand"

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { user, logout, isLoading } = useAuth()
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const pathname = usePathname()
  const isDashboardRoute = pathname === "/dashboard"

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

  const roleItems = MENU_ITEMS[user.role]
  const preferredMobileIds =
    user.role === "doctor"
      ? ["dashboard", "queue", "patients", "prescriptions", "admissions"]
      : user.role === "receptionist"
        ? ["dashboard", "appointments", "queue", "admissions", "billing"]
        : ["dashboard", "appointments", "patients", "users", "settings"]

  const mobileNavItems = preferredMobileIds
    .map((id) => roleItems.find((item) => item.id === id))
    .filter((item): item is (typeof roleItems)[number] => Boolean(item))

  return (
    <div className="flex min-h-screen bg-transparent">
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
          <div className="fixed inset-y-0 left-0 w-64 bg-sidebar">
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
        <header className={cn(
          "sticky top-0 z-20 border-b border-white/50 bg-white/70 px-4 py-3 backdrop-blur dark:border-slate-800/85 dark:bg-slate-950/65 md:px-6",
          isDashboardRoute ? "hidden md:block" : "",
        )}>
          <div className="flex flex-wrap items-start gap-3 sm:items-center sm:gap-4">
            {/* Mobile Menu Button */}
            <Button variant="ghost" size="sm" className="md:hidden" onClick={() => setIsMobileSidebarOpen(true)}>
              <Menu className="h-5 w-5" />
            </Button>

            <div className="flex min-w-0 flex-1 items-center gap-3">
              <BrandBadge compact iconSize="sm" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary/80 dark:text-blue-200/85">
                  {brandConfig.name}
                </p>
                <h1 className="truncate text-xl font-semibold capitalize text-foreground">{getCurrentView().replace("-", " ")}</h1>
              </div>
            </div>

            <div className="hidden rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-sm text-primary dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-100 sm:inline-flex">
              <span className="font-medium">{user.name}</span>
              <span className="ml-2 text-xs capitalize opacity-80">{user.role}</span>
            </div>
            <ThemeToggle />
          </div>
        </header>
        <div className={cn(isDashboardRoute ? "hidden md:block" : "")}>
          <SystemStatusBanner />
        </div>

        {/* Main Content */}
        <main className="flex-1 overflow-x-hidden p-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] md:p-6 md:pb-6">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-primary/20 bg-slate-950/95 backdrop-blur md:hidden">
        <div className="grid grid-cols-5 gap-1 px-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] pt-2">
          {mobileNavItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
            return (
              <Link
                key={item.id}
                href={item.href}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center rounded-xl px-1 text-[11px] font-semibold leading-tight transition-colors",
                  active ? "bg-blue-500/20 text-blue-300" : "text-slate-400 hover:text-slate-100",
                )}
              >
                <item.icon className="mb-1 h-4 w-4" />
                <span className="text-center">{item.shortLabel}</span>
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
