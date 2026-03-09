"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { X, LogOut } from "lucide-react"

import { useState } from "react"
import { ConfirmationModal } from "@/components/shared/confirmation-modal"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { User } from "@/types"
import { MENU_ITEMS } from "@/config/roles"
import { BrandBadge } from "@/components/layout/brand-badge"

interface AppSidebarProps {
  user: User
  activeView: string
  onLogout: () => void
  isMobile: boolean
  isOpen: boolean
  onClose: () => void
}

export function AppSidebar({ user, activeView, onLogout, isMobile, isOpen, onClose }: AppSidebarProps) {
  const pathname = usePathname()
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const items = MENU_ITEMS[user.role]
  const sections = items.reduce<Array<{ title: string; items: typeof items }>>((acc, item) => {
    const existing = acc.find((section) => section.title === item.section)
    if (existing) {
      existing.items.push(item)
      return acc
    }

    acc.push({ title: item.section, items: [item] })
    return acc
  }, [])

  const isActive = (href: string) => {
    if (href === "/dashboard") {
      return pathname === "/dashboard" || pathname === "/"
    }
    return pathname.startsWith(href)
  }

  const handleLinkClick = () => {
    if (isMobile) {
      onClose()
    }
  }

  // Update the logout button click handler
  const handleLogoutClick = () => {
    setShowLogoutConfirm(true)
  }

  const confirmLogout = () => {
    setShowLogoutConfirm(false)
    onLogout()
  }

  return (
    <div className="flex h-full flex-col border-r border-sidebar-border/60 bg-sidebar text-sidebar-foreground">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-sidebar-border/60 p-4">
        <BrandBadge
          subtitle={`${user.role} Panel`}
          iconContainerClassName="bg-white/15"
          fallbackIconClassName="text-white"
          nameClassName="text-white"
          subtitleClassName="capitalize text-sidebar-foreground/75"
        />

        {/* Close button for mobile */}
        {isMobile && (
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 p-4">
        <div className="space-y-5">
          {sections.map((section) => (
            <div key={section.title} className="space-y-1">
              <p className="mb-3 text-xs font-medium uppercase tracking-wider text-sidebar-foreground/70">{section.title}</p>
              {section.items.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={handleLinkClick}
                  className={cn(
                    "block w-full",
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer",
                    isActive(item.href)
                      ? "border border-white/35 bg-white/20 text-white shadow-sm"
                      : "text-sidebar-foreground/85 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </nav>

      {/* Footer */}
      <div className="border-t border-sidebar-border/60 p-4">
        <div className="space-y-3">
          <div className="text-sm">
            <div className="font-medium text-white">{user.name}</div>
            <div className="capitalize text-sidebar-foreground/75">{user.role}</div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogoutClick}
            className="w-full justify-start text-sidebar-foreground/85 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </Button>
        </div>
      </div>
      <ConfirmationModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={confirmLogout}
        title="Sign Out"
        message="Are you sure you want to log out? You will need to sign in again to access your dashboard."
        confirmText="Yes, Sign Out"
        cancelText="Cancel"
        variant="default"
      />
    </div>
  )
}
