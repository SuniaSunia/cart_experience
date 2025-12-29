// Unit Tests for Utility Functions

import { Cart, CartItem } from "../src/models";
import { ValidationError } from "../src/errors";
import {
  validateCartItem,
  calculateCartSummary,
  toApiResponse,
} from "../src/utils";

describe("validateCartItem", () => {
  it("should pass validation for valid item", () => {
    const item: CartItem = {
      itemId: "device-iphone-15-pro",
      name: "iPhone 15 Pro",
      quantity: 1,
      price: 1299.99,
    };

    expect(() => validateCartItem(item)).not.toThrow();
  });

  it("should throw ValidationError for missing itemId", () => {
    const item: any = {
      name: "iPhone 15 Pro",
      quantity: 1,
      price: 1299.99,
    };

    expect(() => validateCartItem(item)).toThrow(ValidationError);
  });

  it("should throw ValidationError for invalid quantity", () => {
    const item: CartItem = {
      itemId: "device-iphone-15-pro",
      name: "iPhone 15 Pro",
      quantity: 0,
      price: 1299.99,
    };

    expect(() => validateCartItem(item)).toThrow(ValidationError);
  });

  it("should throw ValidationError for negative price", () => {
    const item: CartItem = {
      itemId: "device-iphone-15-pro",
      name: "iPhone 15 Pro",
      quantity: 1,
      price: -100,
    };

    expect(() => validateCartItem(item)).toThrow(ValidationError);
  });

  it("should throw ValidationError for invalid chargeType", () => {
    const item: any = {
      itemId: "device-iphone-15-pro",
      name: "iPhone 15 Pro",
      quantity: 1,
      price: 1299.99,
      chargeType: "invalid",
    };

    expect(() => validateCartItem(item)).toThrow(ValidationError);
  });
});

describe("calculateCartSummary", () => {
  it("should calculate totals correctly", () => {
    const cart: Cart = {
      cartId: "cart-123",
      items: [
        {
          itemId: "item-1",
          name: "Item 1",
          quantity: 2,
          price: 10.0,
        },
        {
          itemId: "item-2",
          name: "Item 2",
          quantity: 3,
          price: 5.0,
        },
      ],
      totalItems: 5,
      lastModified: new Date(),
    };

    const summary = calculateCartSummary(cart);

    expect(summary.totalItems).toBe(5);
    expect(summary.subtotal).toBe(35.0); // 2*10 + 3*5
    expect(summary.tax).toBe(0);
    expect(summary.discounts).toBe(0);
    expect(summary.total).toBe(35.0);
  });

  it("should compute telecom fields for items with chargeType", () => {
    const cart: Cart = {
      cartId: "cart-123",
      items: [
        {
          itemId: "device-iphone",
          name: "iPhone",
          quantity: 1,
          price: 1299.99,
          chargeType: "one_time",
        },
        {
          itemId: "plan-unlimited",
          name: "Unlimited Plan",
          quantity: 1,
          price: 85.0,
          chargeType: "recurring",
        },
        {
          itemId: "item-no-charge-type",
          name: "Item",
          quantity: 1,
          price: 10.0,
        },
      ],
      totalItems: 3,
      lastModified: new Date(),
    };

    const summary = calculateCartSummary(cart);

    expect(summary.oneTimeCharges).toBe(1299.99);
    expect(summary.recurringCharges).toBe(85.0);
    expect(summary.estimatedMonthlyTotal).toBe(85.0);
  });

  it("should exclude items without chargeType from telecom fields", () => {
    const cart: Cart = {
      cartId: "cart-123",
      items: [
        {
          itemId: "device-iphone",
          name: "iPhone",
          quantity: 1,
          price: 1299.99,
          chargeType: "one_time",
        },
        {
          itemId: "plan-unlimited",
          name: "Unlimited Plan",
          quantity: 1,
          price: 85.0,
          chargeType: "recurring",
        },
        {
          itemId: "item-without-charge-type",
          name: "Item Without ChargeType",
          quantity: 2,
          price: 50.0,
          // No chargeType
        },
        {
          itemId: "another-item-without-charge-type",
          name: "Another Item",
          quantity: 1,
          price: 25.0,
          // No chargeType
        },
      ],
      totalItems: 5, // Computed: 1 + 1 + 2 + 1 = 5
      lastModified: new Date(),
    };

    const summary = calculateCartSummary(cart);

    // Total items should be sum of quantities: 1 + 1 + 2 + 1 = 5
    expect(summary.totalItems).toBe(5);
    // Subtotal should include all items
    expect(summary.subtotal).toBe(1299.99 + 85.0 + 100.0 + 25.0); // 1509.99

    // Telecom fields should only include items with chargeType
    expect(summary.oneTimeCharges).toBe(1299.99); // Only one_time item
    expect(summary.recurringCharges).toBe(85.0); // Only recurring item
    // estimatedMonthlyTotal should only include recurring items (excludes items without chargeType)
    expect(summary.estimatedMonthlyTotal).toBe(85.0); // Only recurring, not 85.0 + 50.0*2 + 25.0
  });

  it("should omit telecom fields if no items have chargeType", () => {
    const cart: Cart = {
      cartId: "cart-123",
      items: [
        {
          itemId: "item-1",
          name: "Item 1",
          quantity: 1,
          price: 10.0,
        },
      ],
      totalItems: 1,
      lastModified: new Date(),
    };

    const summary = calculateCartSummary(cart);

    expect(summary.oneTimeCharges).toBeUndefined();
    expect(summary.recurringCharges).toBeUndefined();
    expect(summary.estimatedMonthlyTotal).toBeUndefined();
  });
});

describe("toApiResponse", () => {
  it("should transform cart to API response format", () => {
    const cart: Cart = {
      cartId: "cart-123",
      items: [
        {
          itemId: "item-1",
          name: "Item 1",
          quantity: 1,
          price: 10.0,
          addedAt: new Date("2024-01-15T10:00:00Z"),
        },
      ],
      totalItems: 1,
      lastModified: new Date("2024-01-15T10:00:00Z"),
    };

    const expiresAt = new Date("2024-01-15T10:15:00Z");
    const response = toApiResponse(cart, expiresAt);

    expect(response.cartId).toBe("cart-123");
    expect(response.items).toHaveLength(1);
    expect(response.items[0].addedAt).toBe("2024-01-15T10:00:00.000Z");
    expect(response.expiresAt).toBe("2024-01-15T10:15:00.000Z");
    expect(response.summary).toBeDefined();
  });
});

