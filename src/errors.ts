// Custom Error Classes

export class CartExpiredError extends Error {
  constructor(public readonly contextId: string) {
    super(`Cart expired: ${contextId}`);
    this.name = "CartExpiredError";
  }
}

export class CartNotFoundError extends Error {
  constructor(public readonly contextId: string) {
    super(`Cart not found: ${contextId}`);
    this.name = "CartNotFoundError";
  }
}

export class ItemNotFoundError extends Error {
  constructor(public readonly itemId: string) {
    super(`Item not found: ${itemId}`);
    this.name = "ItemNotFoundError";
  }
}

export class EmptyCartError extends Error {
  constructor() {
    super("Cart is empty");
    this.name = "EmptyCartError";
  }
}

export class ValidationError extends Error {
  constructor(
    public readonly field: string,
    message: string
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

