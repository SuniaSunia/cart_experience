// Pure Functions

import { Cart, CartItem } from "./models";
import { ValidationError } from "./errors";

export interface CartSummary {
  totalItems: number;
  subtotal: number;
  tax?: number;
  discounts?: number;
  total: number;
  estimatedMonthlyTotal?: number;
  oneTimeCharges?: number;
  recurringCharges?: number;
}

export interface CartResponse {
  cartId: string;
  items: Array<Omit<CartItem, "addedAt"> & { addedAt?: string }>;
  summary: CartSummary;
  expiresAt: string;
  lastModified: string;
}

export function validateCartItem(item: CartItem): void {
  // Check for missing required fields (1004)
  if (!item.itemId || typeof item.itemId !== "string" || item.itemId.trim() === "") {
    throw new ValidationError("itemId", "itemId is required and must be a non-empty string");
  }

  if (!item.name || typeof item.name !== "string" || item.name.trim() === "") {
    throw new ValidationError("name", "name is required and must be a non-empty string");
  }

  // Check if quantity is missing (1004) vs invalid (1001)
  if (item.quantity === undefined || item.quantity === null) {
    throw new ValidationError("quantity", "quantity is required");
  }

  if (typeof item.quantity !== "number" || !Number.isInteger(item.quantity) || item.quantity <= 0) {
    throw new ValidationError("quantity", "quantity must be a positive integer");
  }

  // Check if price is missing (1004) vs invalid (1003)
  if (item.price === undefined || item.price === null) {
    throw new ValidationError("price", "price is required");
  }

  if (typeof item.price !== "number" || item.price < 0) {
    throw new ValidationError("price", "price must be a non-negative number");
  }

  if (
    item.chargeType !== undefined &&
    item.chargeType !== "one_time" &&
    item.chargeType !== "recurring"
  ) {
    throw new ValidationError(
      "chargeType",
      "chargeType must be 'one_time' or 'recurring' if provided"
    );
  }
}

export function calculateCartSummary(cart: Cart): CartSummary {
  const totalItems = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  const tax = 0; // Reserved for future
  const discounts = 0; // Reserved for future
  const total = subtotal + (tax || 0) - (discounts || 0);

  // Telecom fields - only computed for items with chargeType
  const recurringItems = cart.items.filter((i) => i.chargeType === "recurring");
  const oneTimeItems = cart.items.filter((i) => i.chargeType === "one_time");

  const estimatedMonthlyTotal =
    recurringItems.length > 0
      ? recurringItems.reduce((sum, item) => sum + item.price * item.quantity, 0)
      : undefined;

  const oneTimeCharges =
    oneTimeItems.length > 0
      ? oneTimeItems.reduce((sum, item) => sum + item.price * item.quantity, 0)
      : undefined;

  const recurringCharges =
    recurringItems.length > 0
      ? recurringItems.reduce((sum, item) => sum + item.price * item.quantity, 0)
      : undefined;

  const summary: CartSummary = {
    totalItems,
    subtotal,
    tax,
    discounts,
    total,
  };

  if (estimatedMonthlyTotal !== undefined) {
    summary.estimatedMonthlyTotal = estimatedMonthlyTotal;
  }
  if (oneTimeCharges !== undefined) {
    summary.oneTimeCharges = oneTimeCharges;
  }
  if (recurringCharges !== undefined) {
    summary.recurringCharges = recurringCharges;
  }

  return summary;
}

export function toApiResponse(
  cart: Cart,
  expiresAt: Date
): CartResponse {
  const summary = calculateCartSummary(cart);

  return {
    cartId: cart.cartId,
    items: cart.items.map((item) => ({
      itemId: item.itemId,
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      chargeType: item.chargeType,
      addedAt: item.addedAt?.toISOString(),
    })),
    summary,
    expiresAt: expiresAt.toISOString(),
    lastModified: cart.lastModified.toISOString(),
  };
}

