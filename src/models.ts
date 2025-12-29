// Data Models

export interface CartContext {
  contextId: string;
  createdAt: Date;
  expiresAt: Date; // createdAt + TTL
}

export function isContextExpired(
  context: CartContext,
  now: Date = new Date()
): boolean {
  return context.expiresAt < now;
}

export interface CartItem {
  itemId: string;
  name: string;
  quantity: number; // > 0
  price: number; // >= 0
  chargeType?: "one_time" | "recurring"; // Optional: enables telecom summary computation
  addedAt?: Date; // Optional
}

export interface Cart {
  cartId: string; // Equals contextId internally, but only cartId exposed in API
  items: CartItem[];
  totalItems: number; // Computed: sum of quantities
  lastModified: Date;
}

