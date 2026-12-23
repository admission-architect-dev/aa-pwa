/**
 * PAY: products grant entitlements; features check entitlements, never payments
 * (SRD 4.5). Feature keys are the vocabulary features use.
 */
export const FEATURE_KEYS = {
  mentor_session: "Mentor session credits",
  mock_premium: "Premium mock tests",
  ai_premium: "AI assistant premium",
  speaking_premium: "Speaking AI premium",
  internship_access: "Internship programme",
  service_request: "Paid service",
  psy_full_report: "Full career test report",
} as const;
export type FeatureKey = keyof typeof FEATURE_KEYS;
export const FEATURE_KEY_LIST = Object.keys(FEATURE_KEYS) as [FeatureKey, ...FeatureKey[]];

export const PRODUCT_TYPES = {
  session: "Single mentor session",
  package: "Mentorship package",
  digital: "Digital access (mocks, AI)",
  subscription: "Subscription",
  internship: "Internship fee",
  service: "Service",
} as const;
export type ProductType = keyof typeof PRODUCT_TYPES;
export const PRODUCT_TYPE_LIST = Object.keys(PRODUCT_TYPES) as [ProductType, ...ProductType[]];

/** Products bought on /payments; sessions, services and internships are bought from their own pages. */
export const SHOP_TYPES: readonly ProductType[] = ["package", "digital", "subscription"];

export const CURRENCIES = ["PKR", "USD", "GBP"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const ORDER_STATUSES = ["pending", "paid", "failed", "cancelled", "refunded", "partially_refunded", "flagged"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Waiting for payment",
  paid: "Paid",
  failed: "Payment failed",
  cancelled: "Cancelled",
  refunded: "Refunded",
  partially_refunded: "Partly refunded",
  flagged: "Under review",
};

/** Orders not paid within this time are cancelled and their coupon hold released. */
export const ORDER_EXPIRY_MINUTES = 30;

export const GATEWAY_IDS = ["sandbox"] as const;
export type GatewayId = (typeof GATEWAY_IDS)[number];
