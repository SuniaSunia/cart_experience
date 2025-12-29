// In-Memory Repository Implementation

import { Cart, CartContext } from "./models";
import { ICartRepository } from "./interfaces";

export class InMemoryCartRepository implements ICartRepository {
  private carts = new Map<string, Cart>();
  private contexts = new Map<string, CartContext>();

  async save(cart: Cart): Promise<void> {
    this.carts.set(cart.cartId, cart);
  }

  async findById(cartId: string): Promise<Cart | null> {
    return this.carts.get(cartId) || null;
  }

  async saveContext(context: CartContext): Promise<void> {
    this.contexts.set(context.contextId, context);
  }

  async findContextById(contextId: string): Promise<CartContext | null> {
    return this.contexts.get(contextId) || null;
  }
}

