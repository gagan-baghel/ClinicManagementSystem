export const PAYMENT_METHODS = ["Cash", "UPI", "Card", "NetBanking", "Insurance"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

export function formatINRCurrency(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function normalizeIndianPhone(input: string): string | null {
  const raw = String(input || "").trim();
  if (!raw) return null;

  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }

  if (digits.length === 11 && /^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }

  if (digits.length === 12 && /^91[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(2)}`;
  }

  if (raw.startsWith("+") && /^\+\d{8,15}$/.test(raw)) {
    return raw;
  }

  return null;
}

export function isIndianMobile(normalizedPhone: string): boolean {
  return /^\+91[6-9]\d{9}$/.test(normalizedPhone);
}
