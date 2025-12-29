// Cart Service - Business Logic Layer

import { ISalesforceCartClient, ICartRepository } from "./interfaces";
import { CartItem, Cart } from "./models";
import { CartExpiredError, CartNotFoundError } from "./errors";

export class CartService {
  constructor(
    private readonly salesforceClient: ISalesforceCartClient,
    private readonly repository: ICartRepository
  ) {}

  async addItem(cartId: string | null, item: CartItem): Promise<Cart> {
    // Forgiving behavior for POST /cart/items
    if (!cartId) {
      const context = await this.salesforceClient.createCartContext();
      cartId = context.contextId;
    } else {
      // Validate context exists and is not expired
      try {
        await this.salesforceClient.isContextValid(cartId);
      } catch (error) {
        if (error instanceof CartExpiredError || error instanceof CartNotFoundError) {
          // For POST /cart/items, expired/invalid cart creates new cart (forgiving)
          const context = await this.salesforceClient.createCartContext();
          cartId = context.contextId;
        } else {
          throw error;
        }
      }
    }

    // Get or create cart
    let cart = await this.repository.findById(cartId);
    if (!cart) {
      cart = {
        cartId,
        items: [],
        totalItems: 0,
        lastModified: new Date(),
      };
      await this.repository.save(cart);
    }

    // Add item via Salesforce client
    const updatedCart = await this.salesforceClient.addItem(cartId, item);
    return updatedCart;
  }

  async removeItem(cartId: string, itemId: string): Promise<Cart> {
    // Strict behavior - validate context exists and is not expired
    await this.salesforceClient.isContextValid(cartId);
    return await this.salesforceClient.removeItem(cartId, itemId);
  }

  async getCart(cartId: string): Promise<Cart> {
    // Strict behavior - validate context exists and is not expired
    await this.salesforceClient.isContextValid(cartId);
    const cart = await this.salesforceClient.getCart(cartId);
    if (!cart) {
      throw new CartNotFoundError(cartId);
    }
    return cart;
  }

  async checkout(cartId: string): Promise<{ orderId?: string }> {
    // Strict behavior - validate context exists and is not expired
    await this.salesforceClient.isContextValid(cartId);
    return await this.salesforceClient.checkout(cartId);
  }
}

