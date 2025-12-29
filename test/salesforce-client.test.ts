// Unit Tests for SalesforceCartClientTestDouble

import { SalesforceCartClientTestDouble } from "../src/salesforce-cart-client";
import { FixedTtlStrategy } from "../src/expiry-strategy";
import { InMemoryCartRepository } from "../src/repository";
import { CartItem } from "../src/models";
import {
  CartExpiredError,
  CartNotFoundError,
  ItemNotFoundError,
  EmptyCartError,
} from "../src/errors";

describe("SalesforceCartClientTestDouble", () => {
  let client: SalesforceCartClientTestDouble;
  let repository: InMemoryCartRepository;
  let expiryStrategy: FixedTtlStrategy;

  beforeEach(() => {
    expiryStrategy = new FixedTtlStrategy(15 * 60 * 1000); // 15 minutes
    repository = new InMemoryCartRepository();
    client = new SalesforceCartClientTestDouble(expiryStrategy, repository);
  });

  describe("createCartContext", () => {
    it("should create a context with correct expiresAt", async () => {
      jest.useFakeTimers();
      const now = new Date("2024-01-15T10:00:00Z");
      jest.setSystemTime(now);

      const context = await client.createCartContext();

      expect(context.contextId).toBeDefined();
      expect(context.createdAt).toEqual(now);
      expect(context.expiresAt.getTime()).toBe(
        now.getTime() + 15 * 60 * 1000
      );

      jest.useRealTimers();
    });
  });

  describe("addItem", () => {
    it("should add item to cart", async () => {
      const context = await client.createCartContext();
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };

      const cart = await client.addItem(context.contextId, item);

      expect(cart.items).toHaveLength(1);
      expect(cart.items[0].itemId).toBe("device-iphone-15-pro");
      expect(cart.totalItems).toBe(1);
    });

    it("should update quantity if item exists (idempotent)", async () => {
      const context = await client.createCartContext();
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };

      await client.addItem(context.contextId, item);
      const cart = await client.addItem(context.contextId, {
        ...item,
        quantity: 2,
      });

      expect(cart.items).toHaveLength(1);
      expect(cart.items[0].quantity).toBe(2); // Sets quantity, doesn't increment
      expect(cart.totalItems).toBe(2);
    });

    it("should throw CartExpiredError for expired context", async () => {
      const context = await client.createCartContext();
      const expiredContext = {
        ...context,
        expiresAt: new Date(Date.now() - 1000),
      };
      await repository.saveContext(expiredContext);

      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };

      await expect(
        client.addItem(context.contextId, item)
      ).rejects.toThrow(CartExpiredError);
    });
  });

  describe("removeItem", () => {
    it("should remove item from cart", async () => {
      const context = await client.createCartContext();
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };

      await client.addItem(context.contextId, item);
      const cart = await client.removeItem(context.contextId, item.itemId);

      expect(cart.items).toHaveLength(0);
    });

    it("should throw ItemNotFoundError when item doesn't exist", async () => {
      const context = await client.createCartContext();
      const item: CartItem = {
        itemId: "existing-item",
        name: "Existing Item",
        quantity: 1,
        price: 10.0,
      };
      await client.addItem(context.contextId, item);

      await expect(
        client.removeItem(context.contextId, "non-existent-item")
      ).rejects.toThrow(ItemNotFoundError);
    });
  });

  describe("isContextValid", () => {
    it("should return true for valid context", async () => {
      const context = await client.createCartContext();
      const isValid = await client.isContextValid(context.contextId);
      expect(isValid).toBe(true);
    });

    it("should throw CartExpiredError for expired context", async () => {
      jest.useFakeTimers();
      const now = new Date("2024-01-15T10:00:00Z");
      jest.setSystemTime(now);

      const context = await client.createCartContext();
      const expiredContext = {
        ...context,
        expiresAt: new Date(now.getTime() - 1000),
      };
      await repository.saveContext(expiredContext);

      await expect(
        client.isContextValid(context.contextId)
      ).rejects.toThrow(CartExpiredError);

      jest.useRealTimers();
    });

    it("should throw CartNotFoundError for non-existent context", async () => {
      await expect(
        client.isContextValid("non-existent-context")
      ).rejects.toThrow(CartNotFoundError);
    });
  });

  describe("checkout", () => {
    it("should throw EmptyCartError for empty cart", async () => {
      const context = await client.createCartContext();
      // Create an empty cart (cart exists but has no items)
      const emptyCart = {
        cartId: context.contextId,
        items: [],
        totalItems: 0,
        lastModified: new Date(),
      };
      await repository.save(emptyCart);

      await expect(
        client.checkout(context.contextId)
      ).rejects.toThrow(EmptyCartError);
    });

    it("should return success for cart with items", async () => {
      const context = await client.createCartContext();
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };
      await client.addItem(context.contextId, item);

      const result = await client.checkout(context.contextId);
      expect(result).toEqual({});
      expect(result.orderId).toBeUndefined();
    });
  });
});

