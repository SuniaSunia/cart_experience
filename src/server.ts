// Express Server Setup

import express, { Request, Response } from "express";
import { FixedTtlStrategy } from "./expiry-strategy";
import { InMemoryCartRepository } from "./repository";
import { SalesforceCartClientTestDouble } from "./salesforce-cart-client";
import { CartService } from "./cart-service";
import { ExperienceApiController } from "./controller";

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// Dependency Injection
const expiryStrategy = new FixedTtlStrategy(15 * 60 * 1000); // 15 minutes TTL
const repository = new InMemoryCartRepository();
const salesforceClient = new SalesforceCartClientTestDouble(
  expiryStrategy,
  repository
);
const cartService = new CartService(salesforceClient, repository);
const controller = new ExperienceApiController(cartService, repository);

// Routes
app.post("/api/v1/cart/items", (req, res) => {
  controller.addItem(req, res).catch((err) => {
    console.error("Error in addItem:", err);
    res.status(500).json({
      error: "Internal server error",
      errorCode: "9001",
      message: "An unexpected error occurred.",
    });
  });
});

app.get("/api/v1/cart", (req, res) => {
  controller.getCart(req, res).catch((err) => {
    console.error("Error in getCart:", err);
    res.status(500).json({
      error: "Internal server error",
      errorCode: "9001",
      message: "An unexpected error occurred.",
    });
  });
});

app.delete("/api/v1/cart/items/:itemId", (req, res) => {
  controller.removeItem(req, res).catch((err) => {
    console.error("Error in removeItem:", err);
    res.status(500).json({
      error: "Internal server error",
      errorCode: "9001",
      message: "An unexpected error occurred.",
    });
  });
});

app.post("/api/v1/cart/checkout", (req, res) => {
  controller.checkout(req, res).catch((err) => {
    console.error("Error in checkout:", err);
    res.status(500).json({
      error: "Internal server error",
      errorCode: "9001",
      message: "An unexpected error occurred.",
    });
  });
});

// Health check
app.get("/health", (req: Request, res: Response) => {
  res.status(200).json({ status: "ok" });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;

