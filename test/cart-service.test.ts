// Unit Tests for CartService

import { CartService } from "../src/cart-service";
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

describe("CartService", () => {
  let cartService: CartService;
  let salesforceClient: SalesforceCartClientTestDouble;
  let repository: InMemoryCartRepository;

  beforeEach(() => {
    const expiryStrategy = new FixedTtlStrategy(15 * 60 * 1000);
    repository = new InMemoryCartRepository();
    salesforceClient = new SalesforceCartClientTestDouble(
      expiryStrategy,
      repository
    );
    cartService = new CartService(salesforceClient, repository);
  });

  describe("addItem", () => {
    it("should create new cart when cartId is null", async () => {
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };

      const cart = await cartService.addItem(null, item);

      expect(cart.cartId).toBeDefined();
      expect(cart.items).toHaveLength(1);
    });

    it("should create new cart when cartId is invalid (forgiving)", async () => {
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };

      const cart = await cartService.addItem("invalid-cart-id", item);

      expect(cart.cartId).toBeDefined();
      expect(cart.items).toHaveLength(1);
    });

    it("should create new cart when cartId is expired (forgiving)", async () => {
      jest.useFakeTimers();
      const now = new Date("2024-01-15T10:00:00Z");
      jest.setSystemTime(now);

      const expiredContext = await salesforceClient.createCartContext();
      const expiredContextData = {
        ...expiredContext,
        expiresAt: new Date(now.getTime() - 1000),
      };
      await repository.saveContext(expiredContextData);

      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };

      const cart = await cartService.addItem(expiredContext.contextId, item);

      expect(cart.cartId).toBeDefined();
      expect(cart.cartId).not.toBe(expiredContext.contextId); // New cart created
      expect(cart.items).toHaveLength(1);

      jest.useRealTimers();
    });

    it("should use existing cart when cartId is valid", async () => {
      const context = await salesforceClient.createCartContext();
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };

      const cart1 = await cartService.addItem(context.contextId, item);
      const cart2 = await cartService.addItem(context.contextId, {
        ...item,
        itemId: "device-ipad",
        name: "iPad",
      });

      expect(cart1.cartId).toBe(cart2.cartId);
      expect(cart2.items).toHaveLength(2);
    });
  });

  describe("removeItem", () => {
    it("should remove item from cart", async () => {
      const context = await salesforceClient.createCartContext();
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };
      await cartService.addItem(context.contextId, item);

      const cart = await cartService.removeItem(context.contextId, item.itemId);

      expect(cart.items).toHaveLength(0);
    });

    it("should throw ItemNotFoundError when item doesn't exist", async () => {
      const context = await salesforceClient.createCartContext();
      const item: CartItem = {
        itemId: "existing-item",
        name: "Existing Item",
        quantity: 1,
        price: 10.0,
      };
      await cartService.addItem(context.contextId, item);

      await expect(
        cartService.removeItem(context.contextId, "non-existent-item")
      ).rejects.toThrow(ItemNotFoundError);
    });

    it("should throw CartExpiredError for expired cart", async () => {
      jest.useFakeTimers();
      const now = new Date("2024-01-15T10:00:00Z");
      jest.setSystemTime(now);

      const expiredContext = await salesforceClient.createCartContext();
      const expiredContextData = {
        ...expiredContext,
        expiresAt: new Date(now.getTime() - 1000),
      };
      await repository.saveContext(expiredContextData);

      await expect(
        cartService.removeItem(expiredContext.contextId, "item-id")
      ).rejects.toThrow(CartExpiredError);

      jest.useRealTimers();
    });
  });

  describe("getCart", () => {
    it("should return cart when valid", async () => {
      const context = await salesforceClient.createCartContext();
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };
      await cartService.addItem(context.contextId, item);

      const cart = await cartService.getCart(context.contextId);

      expect(cart.cartId).toBe(context.contextId);
      expect(cart.items).toHaveLength(1);
    });

    it("should throw CartNotFoundError for invalid cartId", async () => {
      await expect(
        cartService.getCart("non-existent-cart-id")
      ).rejects.toThrow(CartNotFoundError);
    });
  });

  describe("checkout", () => {
    it("should throw EmptyCartError for empty cart", async () => {
      const context = await salesforceClient.createCartContext();
      // Create an empty cart (cart exists but has no items)
      const emptyCart = {
        cartId: context.contextId,
        items: [],
        totalItems: 0,
        lastModified: new Date(),
      };
      await repository.save(emptyCart);

      await expect(
        cartService.checkout(context.contextId)
      ).rejects.toThrow(EmptyCartError);
    });

    it("should return success for cart with items", async () => {
      const context = await salesforceClient.createCartContext();
      const item: CartItem = {
        itemId: "device-iphone-15-pro",
        name: "iPhone 15 Pro",
        quantity: 1,
        price: 1299.99,
      };
      await cartService.addItem(context.contextId, item);

      const result = await cartService.checkout(context.contextId);

      expect(result).toEqual({});
      expect(result.orderId).toBeUndefined();
    });
  });
});

