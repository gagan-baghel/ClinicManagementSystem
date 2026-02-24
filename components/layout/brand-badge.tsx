"use client"

import Image from "next/image"
import { Stethoscope } from "lucide-react"
import { useState } from "react"
import { brandConfig } from "@/config/brand"
import { cn } from "@/lib/utils"

interface BrandBadgeProps {
  className?: string
  iconContainerClassName?: string
  nameClassName?: string
  subtitleClassName?: string
  fallbackIconClassName?: string
  subtitle?: string
  compact?: boolean
  iconSize?: "sm" | "md" | "lg"
}

const iconSizeClasses: Record<NonNullable<BrandBadgeProps["iconSize"]>, string> = {
  sm: "h-8 w-8",
  md: "h-9 w-9",
  lg: "h-10 w-10",
}

export function BrandBadge({
  className,
  iconContainerClassName,
  nameClassName,
  subtitleClassName,
  fallbackIconClassName,
  subtitle,
  compact = false,
  iconSize = "md",
}: BrandBadgeProps) {
  const [imageFailed, setImageFailed] = useState(false)
  const hasLogo = Boolean(brandConfig.logo.src) && !imageFailed

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        className={cn(
          "relative shrink-0 overflow-hidden rounded-lg bg-primary/10 p-2",
          iconSizeClasses[iconSize],
          iconContainerClassName,
        )}
      >
        {hasLogo ? (
          <Image
            src={brandConfig.logo.src}
            alt={brandConfig.logo.alt}
            fill
            sizes="40px"
            className="object-contain p-1"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <Stethoscope className={cn("h-5 w-5 text-primary", fallbackIconClassName)} />
        )}
      </div>

      {!compact && (
        <div>
          <h2 className={cn("font-semibold text-foreground", nameClassName)}>{brandConfig.name}</h2>
          {subtitle ? <p className={cn("text-xs text-muted-foreground", subtitleClassName)}>{subtitle}</p> : null}
        </div>
      )}
    </div>
  )
}

