// Salesforce Cart Client Test Double

import {
  ISalesforceCartClient,
  ICartRepository,
} from "./interfaces";
import { IExpiryStrategy } from "./interfaces";
import { CartContext, CartItem, Cart } from "./models";
import {
  CartExpiredError,
  CartNotFoundError,
  ItemNotFoundError,
  EmptyCartError,
} from "./errors";

export class SalesforceCartClientTestDouble implements ISalesforceCartClient {
  constructor(
    private readonly expiryStrategy: IExpiryStrategy,
    private readonly repository: ICartRepository
  ) {}

  async createCartContext(): Promise<CartContext> {
    const contextId = `cart-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const createdAt = new Date();
    const expiresAt = new Date(
      createdAt.getTime() + (this.expiryStrategy as any).getTtlMs()
    );

    const context: CartContext = {
      contextId,
      createdAt,
      expiresAt,
    };

    await this.repository.saveContext(context);
    return context;
  }

  async addItem(contextId: string, item: CartItem): Promise<Cart> {
    await this.validateContext(contextId);

    let cart = await this.repository.findById(contextId);
    if (!cart) {
      // Create cart if it doesn't exist
      cart = {
        cartId: contextId,
        items: [],
        totalItems: 0,
        lastModified: new Date(),
      };
      await this.repository.save(cart);
    }

    // Idempotent: if item exists, set quantity to provided value (not increment)
    const existingItemIndex = cart.items.findIndex(
      (i) => i.itemId === item.itemId
    );
    if (existingItemIndex >= 0) {
      cart.items[existingItemIndex].quantity = item.quantity;
      cart.items[existingItemIndex].price = item.price;
      if (item.chargeType) {
        cart.items[existingItemIndex].chargeType = item.chargeType;
      }
    } else {
      cart.items.push({
        ...item,
        addedAt: item.addedAt || new Date(),
      });
    }

    cart.totalItems = this.calculateTotalItems(cart.items);
    cart.lastModified = new Date();

    await this.repository.save(cart);
    return cart;
  }

  async removeItem(contextId: string, itemId: string): Promise<Cart> {
    await this.validateContext(contextId);

    const cart = await this.repository.findById(contextId);
    if (!cart) {
      throw new CartNotFoundError(contextId);
    }

    const itemIndex = cart.items.findIndex((i) => i.itemId === itemId);
    if (itemIndex === -1) {
      throw new ItemNotFoundError(itemId);
    }

    cart.items.splice(itemIndex, 1);
    cart.totalItems = this.calculateTotalItems(cart.items);
    cart.lastModified = new Date();

    await this.repository.save(cart);
    return cart;
  }

  async getCart(contextId: string): Promise<Cart | null> {
    await this.validateContext(contextId);
    return await this.repository.findById(contextId);
  }

  async isContextValid(contextId: string): Promise<boolean> {
    const context = await this.repository.findContextById(contextId);
    if (!context) {
      throw new CartNotFoundError(contextId);
    }

    if (this.expiryStrategy.isExpired(context.expiresAt, new Date())) {
      throw new CartExpiredError(contextId);
    }

    return true;
  }

  async checkout(contextId: string): Promise<{ orderId?: string }> {
    await this.validateContext(contextId);

    const cart = await this.repository.findById(contextId);
    if (!cart) {
      throw new CartNotFoundError(contextId);
    }

    if (cart.items.length === 0) {
      throw new EmptyCartError();
    }

    // Order creation not implemented - orderId omitted
    return {};
  }

  private async validateContext(contextId: string): Promise<void> {
    await this.isContextValid(contextId);
  }

  private calculateTotalItems(items: CartItem[]): number {
    return items.reduce((sum, item) => sum + item.quantity, 0);
  }
}

