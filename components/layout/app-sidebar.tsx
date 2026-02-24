"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Stethoscope, X, LogOut } from "lucide-react"

import { useState } from "react"
import { ConfirmationModal } from "@/components/shared/confirmation-modal"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { User } from "@/types"
import { MENU_ITEMS } from "@/config/roles"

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
    <div className="flex flex-col h-full bg-card border-r border-border">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Stethoscope className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="font-semibold text-foreground">MediFlow</h2>
            <p className="text-xs text-muted-foreground capitalize">{user.role} Panel</p>
          </div>
        </div>

        {/* Close button for mobile */}
        {isMobile && (
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 p-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Navigation</p>
          {items.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              onClick={handleLinkClick}
              className={cn(
                "block w-full",
                "flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer",
                isActive(item.href)
                  ? "bg-primary/10 text-primary border border-primary/20"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-border">
        <div className="space-y-3">
          <div className="text-sm">
            <div className="font-medium text-foreground">{user.name}</div>
            <div className="text-muted-foreground capitalize">{user.role}</div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogoutClick}
            className="w-full justify-start text-muted-foreground hover:text-foreground hover:bg-accent"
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
