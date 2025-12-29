// Experience API Controller - HTTP Layer

import { Request, Response } from "express";
import { CartService } from "./cart-service";
import { ICartRepository } from "./interfaces";
import { CartItem } from "./models";
import {
  CartExpiredError,
  CartNotFoundError,
  ItemNotFoundError,
  EmptyCartError,
  ValidationError,
} from "./errors";
import { validateCartItem, toApiResponse } from "./utils";

export class ExperienceApiController {
  constructor(
    private readonly cartService: CartService,
    private readonly repository: ICartRepository
  ) {}

  /**
   * POST /api/v1/cart/items
   * Adds an item to the cart.
   */
  async addItem(req: Request, res: Response): Promise<void> {
    try {
      const cartId = req.headers["x-cart-id"] as string | undefined;
      const item: CartItem = req.body;

      // Validate request body
      validateCartItem(item);

      // Add item (creates cart if needed - forgiving behavior)
      const cart = await this.cartService.addItem(cartId || null, item);

      // Get context for expiresAt
      const context = await this.repository.findContextById(cart.cartId);
      if (!context) {
        res.status(500).json({
          error: "Internal server error",
          errorCode: "9001",
          message: "Failed to retrieve cart context.",
        });
        return;
      }

      const response = toApiResponse(cart, context.expiresAt);
      res.status(200).json(response);
    } catch (error) {
      this.handleError(error, res);
    }
  }

  /**
   * GET /api/v1/cart
   * Retrieves the current cart state.
   */
  async getCart(req: Request, res: Response): Promise<void> {
    try {
      const cartId = req.headers["x-cart-id"] as string | undefined;

      if (!cartId) {
        res.status(400).json({
          error: "Bad request",
          errorCode: "1004",
          message: "x-cart-id header is required.",
        });
        return;
      }

      const cart = await this.cartService.getCart(cartId);
      const context = await this.repository.findContextById(cart.cartId);
      if (!context) {
        res.status(500).json({
          error: "Internal server error",
          errorCode: "9001",
          message: "Failed to retrieve cart context.",
        });
        return;
      }

      const response = toApiResponse(cart, context.expiresAt);
      res.status(200).json(response);
    } catch (error) {
      this.handleError(error, res);
    }
  }

  /**
   * DELETE /api/v1/cart/items/:itemId
   * Removes an item from the cart.
   */
  async removeItem(req: Request, res: Response): Promise<void> {
    try {
      const cartId = req.headers["x-cart-id"] as string | undefined;
      const itemId = req.params.itemId;

      if (!cartId) {
        res.status(400).json({
          error: "Bad request",
          errorCode: "1004",
          message: "x-cart-id header is required.",
        });
        return;
      }

      const cart = await this.cartService.removeItem(cartId, itemId);
      const context = await this.repository.findContextById(cart.cartId);
      if (!context) {
        res.status(500).json({
          error: "Internal server error",
          errorCode: "9001",
          message: "Failed to retrieve cart context.",
        });
        return;
      }

      const response = toApiResponse(cart, context.expiresAt);
      res.status(200).json(response);
    } catch (error) {
      this.handleError(error, res);
    }
  }

  /**
   * POST /api/v1/cart/checkout
   * Validates and finalizes cart for checkout.
   */
  async checkout(req: Request, res: Response): Promise<void> {
    try {
      const cartId = req.headers["x-cart-id"] as string | undefined;

      if (!cartId) {
        res.status(400).json({
          error: "Bad request",
          errorCode: "1004",
          message: "x-cart-id header is required.",
        });
        return;
      }

      const result = await this.cartService.checkout(cartId);
      res.status(200).json({
        status: "success",
        message: "Checkout completed successfully.",
        cartId,
        ...result, // orderId omitted in this implementation
      });
    } catch (error) {
      this.handleError(error, res);
    }
  }

  private handleError(error: unknown, res: Response): void {
    if (error instanceof ValidationError) {
      let errorCode = "1004"; // Default to missing field
      
      // Map validation errors to SPEC-B error codes
      if (error.field === "quantity") {
        // Check message to distinguish missing vs invalid
        if (error.message.includes("is required")) {
          errorCode = "1004"; // Missing field
        } else {
          errorCode = "1001"; // Invalid quantity
        }
      } else if (error.field === "price") {
        // Check message to distinguish missing vs invalid
        if (error.message.includes("is required")) {
          errorCode = "1004"; // Missing field
        } else {
          errorCode = "1003"; // Invalid price
        }
      } else if (error.field === "itemId" || error.field === "name") {
        errorCode = "1004"; // Missing required field
      } else if (error.field === "chargeType") {
        errorCode = "1005"; // Invalid chargeType
      }

      res.status(400).json({
        error: "Bad request",
        errorCode,
        message: error.message,
      });
      return;
    }

    if (error instanceof CartExpiredError) {
      res.status(404).json({
        error: "Cart expired",
        errorCode: "3001",
        message: "Your cart has expired. Please start a new cart.",
      });
      return;
    }

    if (error instanceof CartNotFoundError) {
      res.status(404).json({
        error: "Cart not found",
        errorCode: "3002",
        message: "No cart found with the provided cart ID.",
      });
      return;
    }

    if (error instanceof ItemNotFoundError) {
      res.status(400).json({
        error: "Item not in cart",
        errorCode: "2001",
        message: "The item you are trying to remove is not in the cart.",
      });
      return;
    }

    if (error instanceof EmptyCartError) {
      res.status(400).json({
        error: "Empty cart",
        errorCode: "4001",
        message: "Cannot proceed with checkout. The cart is empty.",
      });
      return;
    }

    // Unhandled error
    console.error("Unhandled error:", error);
    res.status(500).json({
      error: "Internal server error",
      errorCode: "9001",
      message: "An unexpected error occurred.",
    });
  }
}

