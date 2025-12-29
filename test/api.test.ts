// API Integration Tests

import request from "supertest";
import app from "../src/server";
import { FixedTtlStrategy } from "../src/expiry-strategy";
import { InMemoryCartRepository } from "../src/repository";
import { SalesforceCartClientTestDouble } from "../src/salesforce-cart-client";

describe("API Integration Tests", () => {
  beforeEach(() => {
    // Reset state by creating new instances
    jest.clearAllMocks();
  });

  describe("POST /api/v1/cart/items", () => {
    it("should create new cart when header is missing (forgiving)", async () => {
      const response = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      expect(response.status).toBe(200);
      expect(response.body.cartId).toBeDefined();
      expect(response.body.items).toHaveLength(1);
    });

    it("should add item to existing cart", async () => {
      // First, create a cart
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      const cartId = createResponse.body.cartId;

      // Add another item
      const addResponse = await request(app)
        .post("/api/v1/cart/items")
        .set("x-cart-id", cartId)
        .send({
          itemId: "plan-unlimited",
          name: "Unlimited Plan",
          quantity: 1,
          price: 85.0,
          chargeType: "recurring",
        });

      expect(addResponse.status).toBe(200);
      expect(addResponse.body.items).toHaveLength(2);
    });

    it("should return 400 for invalid quantity", async () => {
      const response = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 0,
          price: 1299.99,
        });

      expect(response.status).toBe(400);
      expect(response.body.errorCode).toBe("1001");
    });

    it("should return 400 for negative price", async () => {
      const response = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: -100,
        });

      expect(response.status).toBe(400);
      expect(response.body.errorCode).toBe("1003");
    });

    it("should set quantity (idempotent) when adding same item", async () => {
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      const cartId = createResponse.body.cartId;

      // Add same item with quantity 2
      const addResponse = await request(app)
        .post("/api/v1/cart/items")
        .set("x-cart-id", cartId)
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 2,
          price: 1299.99,
        });

      expect(addResponse.status).toBe(200);
      expect(addResponse.body.items).toHaveLength(1);
      expect(addResponse.body.items[0].quantity).toBe(2); // Sets, doesn't increment
    });

    it("should create new cart when cartId is expired (forgiving behavior)", async () => {
      jest.useFakeTimers();
      const now = new Date("2024-01-15T10:00:00Z");
      jest.setSystemTime(now);

      // Create a cart at time T
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      expect(createResponse.status).toBe(200);
      const expiredCartId = createResponse.body.cartId;
      expect(expiredCartId).toBeDefined();

      // Fast-forward time to expire the cart (15 minutes + 1 second)
      const expiredTime = new Date(now.getTime() + 15 * 60 * 1000 + 1000);
      jest.setSystemTime(expiredTime);

      // Try to add item with expired cartId - should create new cart (forgiving behavior)
      const addResponse = await request(app)
        .post("/api/v1/cart/items")
        .set("x-cart-id", expiredCartId)
        .send({
          itemId: "device-ipad",
          name: "iPad",
          quantity: 1,
          price: 799.99,
        });

      expect(addResponse.status).toBe(200);
      expect(addResponse.body.cartId).toBeDefined();
      expect(addResponse.body.cartId).not.toBe(expiredCartId); // New cart created
      expect(addResponse.body.items).toHaveLength(1);
      expect(addResponse.body.items[0].itemId).toBe("device-ipad");
      expect(addResponse.body.items[0].name).toBe("iPad");

      jest.useRealTimers();
    });
  });

  describe("GET /api/v1/cart", () => {
    it("should return 400 when header is missing", async () => {
      const response = await request(app).get("/api/v1/cart");

      expect(response.status).toBe(400);
      expect(response.body.errorCode).toBe("1004");
    });

    it("should return 404 for invalid cartId", async () => {
      const response = await request(app)
        .get("/api/v1/cart")
        .set("x-cart-id", "invalid-cart-id");

      expect(response.status).toBe(404);
      expect(response.body.errorCode).toBe("3002");
    });

    it("should return cart when valid", async () => {
      // Create cart first
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      const cartId = createResponse.body.cartId;

      const getResponse = await request(app)
        .get("/api/v1/cart")
        .set("x-cart-id", cartId);

      expect(getResponse.status).toBe(200);
      expect(getResponse.body.cartId).toBe(cartId);
      expect(getResponse.body.items).toHaveLength(1);
    });

    it("should return 200 with empty items for empty cart", async () => {
      // Create empty cart by creating context then removing item
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      const cartId = createResponse.body.cartId;

      // Remove item
      await request(app)
        .delete(`/api/v1/cart/items/device-iphone-15-pro`)
        .set("x-cart-id", cartId);

      // Get cart
      const getResponse = await request(app)
        .get("/api/v1/cart")
        .set("x-cart-id", cartId);

      expect(getResponse.status).toBe(200);
      expect(getResponse.body.items).toHaveLength(0);
    });
  });

  describe("DELETE /api/v1/cart/items/:itemId", () => {
    it("should return 400 when header is missing", async () => {
      const response = await request(app).delete(
        "/api/v1/cart/items/device-iphone-15-pro"
      );

      expect(response.status).toBe(400);
      expect(response.body.errorCode).toBe("1004");
    });

    it("should return 404 for invalid cartId", async () => {
      const response = await request(app)
        .delete("/api/v1/cart/items/device-iphone-15-pro")
        .set("x-cart-id", "invalid-cart-id");

      expect(response.status).toBe(404);
      expect(response.body.errorCode).toBe("3002");
    });

    it("should return 400 when item not in cart", async () => {
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      const cartId = createResponse.body.cartId;

      const response = await request(app)
        .delete("/api/v1/cart/items/non-existent-item")
        .set("x-cart-id", cartId);

      expect(response.status).toBe(400);
      expect(response.body.errorCode).toBe("2001");
    });

    it("should remove item successfully", async () => {
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      const cartId = createResponse.body.cartId;

      const response = await request(app)
        .delete("/api/v1/cart/items/device-iphone-15-pro")
        .set("x-cart-id", cartId);

      expect(response.status).toBe(200);
      expect(response.body.items).toHaveLength(0);
    });
  });

  describe("POST /api/v1/cart/checkout", () => {
    it("should return 400 when header is missing", async () => {
      const response = await request(app).post("/api/v1/cart/checkout");

      expect(response.status).toBe(400);
      expect(response.body.errorCode).toBe("1004");
    });

    it("should return 404 for invalid cartId", async () => {
      const response = await request(app)
        .post("/api/v1/cart/checkout")
        .set("x-cart-id", "invalid-cart-id");

      expect(response.status).toBe(404);
      expect(response.body.errorCode).toBe("3002");
    });

    it("should return 400 for empty cart", async () => {
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      const cartId = createResponse.body.cartId;

      // Remove item to make cart empty
      await request(app)
        .delete("/api/v1/cart/items/device-iphone-15-pro")
        .set("x-cart-id", cartId);

      const response = await request(app)
        .post("/api/v1/cart/checkout")
        .set("x-cart-id", cartId);

      expect(response.status).toBe(400);
      expect(response.body.errorCode).toBe("4001");
    });

    it("should return success for valid checkout", async () => {
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone-15-pro",
          name: "iPhone 15 Pro",
          quantity: 1,
          price: 1299.99,
        });

      const cartId = createResponse.body.cartId;

      const response = await request(app)
        .post("/api/v1/cart/checkout")
        .set("x-cart-id", cartId);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe("success");
      expect(response.body.cartId).toBe(cartId);
      expect(response.body.orderId).toBeUndefined();
    });
  });

  describe("Telecom summary fields", () => {
    it("should compute telecom fields correctly", async () => {
      const createResponse = await request(app)
        .post("/api/v1/cart/items")
        .send({
          itemId: "device-iphone",
          name: "iPhone",
          quantity: 1,
          price: 1299.99,
          chargeType: "one_time",
        });

      const cartId = createResponse.body.cartId;

      await request(app)
        .post("/api/v1/cart/items")
        .set("x-cart-id", cartId)
        .send({
          itemId: "plan-unlimited",
          name: "Unlimited Plan",
          quantity: 1,
          price: 85.0,
          chargeType: "recurring",
        });

      const getResponse = await request(app)
        .get("/api/v1/cart")
        .set("x-cart-id", cartId);

      expect(getResponse.status).toBe(200);
      expect(getResponse.body.summary.oneTimeCharges).toBe(1299.99);
      expect(getResponse.body.summary.recurringCharges).toBe(85.0);
      expect(getResponse.body.summary.estimatedMonthlyTotal).toBe(85.0);
    });
  });
});

