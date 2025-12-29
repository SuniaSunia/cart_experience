// Core Interfaces

import { CartContext, CartItem, Cart } from "./models";

export interface IExpiryStrategy {
  /**
   * Determines if a context is expired based on expiresAt timestamp.
   */
  isExpired(expiresAt: Date, now: Date): boolean;
}

export interface ISalesforceCartClient {
  /**
   * Creates a new cart context in Salesforce.
   * Returns a context with expiration timestamp.
   */
  createCartContext(): Promise<CartContext>;

  /**
   * Adds an item to the cart via Salesforce.
   * If item already exists, updates quantity (idempotent).
   * Throws error if context is expired or invalid.
   */
  addItem(contextId: string, item: CartItem): Promise<Cart>;

  /**
   * Removes an item from the cart.
   * Throws error if item not found or context expired.
   */
  removeItem(contextId: string, itemId: string): Promise<Cart>;

  /**
   * Retrieves the current cart state.
   * Returns null if context doesn't exist or is expired.
   */
  getCart(contextId: string): Promise<Cart | null>;

  /**
   * Checks if a context is still valid (not expired).
   * This should match real Salesforce behavior exactly.
   * Returns true if valid, throws CartExpiredError if expired,
   * throws CartNotFoundError if context doesn't exist.
   */
  isContextValid(contextId: string): Promise<boolean>;

  /**
   * Validates and finalizes cart for checkout.
   * Returns order confirmation if order creation is implemented.
   * Throws error if cart is empty, expired, or invalid.
   */
  checkout(contextId: string): Promise<{ orderId?: string }>;
}

export interface ICartRepository {
  /**
   * Saves a cart to the repository.
   */
  save(cart: Cart): Promise<void>;

  /**
   * Finds a cart by ID.
   * Returns null if not found.
   */
  findById(cartId: string): Promise<Cart | null>;

  /**
   * Saves a cart context.
   */
  saveContext(context: CartContext): Promise<void>;

  /**
   * Finds a cart context by ID.
   * Returns null if not found.
   */
  findContextById(contextId: string): Promise<CartContext | null>;
}

