import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatINRCurrency } from "@/lib/india";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format a date to ISO string for API requests
 */
export function formatDateForAPI(date: Date): string {
  return date.toISOString();
}

/**
 * Parse ISO date string to Date object
 */
export function parseAPIDate(dateString: string): Date {
  return new Date(dateString);
}

/**
 * Format date for display (e.g., "Jan 16, 2026")
 */
export function formatDateForDisplay(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString('en-GB');
}

/**
 * Format date-time for display (e.g., "26/02/2026, 14:30")
 */
export function formatDateTimeForDisplay(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * Map API status values to consistent UI labels.
 */
export function formatStatusLabel(status: string): string {
  if (!status) return "-";
  switch (status) {
    case "Arrived":
    case "InQueue":
      return "In Queue";
    case "InProgress":
      return "In Progress";
    case "OnHold":
      return "On Hold";
    case "NoShow":
      return "No Show";
    case "PartiallyPaid":
      return "Partially Paid";
    default:
      return status;
  }
}

/**
 * Normalize short free-text labels like reasons to sentence case.
 */
export function formatReasonLabel(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "-";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Format currency for display
 */
export function formatCurrency(amount: number): string {
  return formatINRCurrency(amount);
}

/**
 * Sanitize user input to prevent XSS
 */
export function sanitizeInput(input: string): string {
  return input.trim().replace(/[<>]/g, '');
}

/**
 * Generate a unique ID (for optimistic updates)
 */
export function generateTempId(): string {
  return `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Debounce function for search inputs
 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}
