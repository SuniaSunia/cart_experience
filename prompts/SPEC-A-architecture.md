# SPEC-A: Architecture and Abstractions

## System Context & Goals

So here's the deal: we need to build a thin Experience API that wraps Salesforce's cart context. Salesforce carts are session-based, they expire after 15 minutes, and they're not persistent. Our job is to make this work smoothly for telecom use cases without fighting against Salesforce's design.

I've learned that building too much on top of an external system makes you fight against its design rather than work with it.


### What "Thin" Means Here

No fancy domain models. No trying to make Salesforce look like something it's not. We translate HTTP to Salesforce calls, handle the expiry stuff explicitly, and that's about it.

The 15-minute expiry is real—I've seen teams try to hide this with auto-recovery, and users end up confused when their cart disappears. Better to be explicit about it. When it expires, we tell the client. They decide what to do next.

## Architecture Layers

```
HTTP Layer (ExperienceApiController)
  ↓
Business Logic (CartService)
  ↓
Salesforce Client (SalesforceCartClientTestDouble)
  ↓
In-Memory Store (ICartRepository) + IExpiryStrategy
```

### What "Thin" Means

- No heavy abstractions
- Preserves Salesforce cart semantics
- Minimal HTTP transformation
- Contexts expire after 15 minutes—handle expiry explicitly (no auto-recovery)

### Design Principles

These aren't just buzzwords—they're lessons learned the hard way:

1. **Separation of concerns**: One class, one job. If `CartService` starts handling HTTP parsing, we've messed up. I've debugged enough "god classes" to know this matters.

2. **Testability**: Interfaces everywhere. Not because it's "good design" (though it is), but because I want to swap out Salesforce for a test double without rewriting everything. Been there, done that.

3. **Explicitness over magic**: No hidden expiry checks, no silent failures. If a cart expires, throw an error. If something's wrong, say what's wrong. Magic code is unmaintainable code.

4. **Pragmatic simplicity**: We're not building the perfect system. We're building something that works, is testable, and won't make the next developer hate us. That's enough.

## SOLID Principles (Actually Applied)

here's how we're actually using it:

**SRP**: `SalesforceCartClient` talks to Salesforce. `CartService` coordinates things. `Controller` handles HTTP. That's it. I've seen controllers that also validate business rules, check expiry, and format responses. Don't do that. Split it up.

**OCP**: Interfaces let us swap implementations without touching existing code. Need to test without Salesforce? Implement `ISalesforceCartClient`. Need a different expiry strategy? Implement `IExpiryStrategy`. The rest of the code doesn't care. This isn't theoretical—we actually do this in tests.

**LSP**: The test double MUST behave like real Salesforce. Not "mostly like" or "close enough." I've seen tests pass because the mock was too forgiving, then production breaks. If the test double doesn't throw the same errors at the same times, it's wrong.

**ISP**: Keep interfaces small. If `ICartRepository` grows to 20 methods and `CartService` only uses 5, we've got a problem. Split it.

**DIP**: Constructor injection everywhere. No service locators, no singletons. Makes testing trivial and dependencies obvious. I've refactored enough "new Service()" scattered code to know this matters.

## Design Patterns (The Ones That Actually Help)

I use them when they solve real problems.

### Adapter Pattern

We're adapting Salesforce to HTTP. That's it. Not building a rich domain model (tried that, regretted it). Just translating. If we need more later, we'll add it. But not now.

### Strategy Pattern (For Expiry)

Right now it's a fixed 15-minute TTL. But what if we need business-hours-only expiry? Or user-specific TTLs? Strategy pattern lets us swap it without touching `CartService`. I've had to refactor expiry logic before—this saves us from that pain.

### Repository Pattern (Simplified)

It's just a Map in memory right now. But the interface (`ICartRepository`) means we can swap to Redis or Postgres later without changing `CartService`. Full repository pattern with Unit of Work? Overkill. Simple interface looks perfect.

### Facade Pattern

`CartService` hides the complexity. Controller doesn't need to know about context IDs, expiry checks, or error translation. It just calls `addItem()` and gets a cart back. Clean separation, easier to test.

## Core Abstractions

### ISalesforceCartClient

This interface defines the contract for Salesforce cart operations. Both the test double and (future) real implementation need to satisfy this contract.

```typescript
interface ISalesforceCartClient {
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
   * Throws CartExpiredError if expired (authoritative source for expiry).
   */
  isContextValid(contextId: string): Promise<boolean>;

  /**
   * Validates and finalizes cart for checkout.
   * Returns order confirmation if order creation is implemented.
   * Throws error if cart is empty, expired, or invalid.
   */
  checkout(contextId: string): Promise<{ orderId?: string }>;
}
```

**LSP requirement**: The test double needs to be fully substitutable. This means:

- Same return types (obviously)
- Same error conditions (this is where people mess up—the mock needs to throw `CartExpiredError` at the same time real Salesforce would)
- Same behavior (especially expiry—if the test double doesn't expire contexts correctly, tests lie)

**OCP benefit**: Swap implementations without changing `CartService`. We do this in tests. Could do it in production too if we ever need to.

**ISP**: The interface is focused. All methods are cart-related. If we start adding "sendEmail" or "logAnalytics" here, we've broken it. Keep it focused.

### CartService

Orchestrates cart operations, coordinating between the Salesforce client and repository.

```typescript
class CartService {
  constructor(
    private salesforceClient: ISalesforceCartClient,
    private repository: ICartRepository
  ) {}

  async addItem(cartId: string | null, item: CartItem): Promise<Cart> {
    // 1. Validate expiry via salesforceClient.isContextValid() (throws if expired)
    // 2. Call Salesforce client to add item
    // 3. Update in-memory store
    // 4. Return cart (with cartId only, not contextId)
  }

  async checkout(cartId: string): Promise<{ orderId?: string }> {
    // 1. Validate expiry via salesforceClient.isContextValid()
    // 2. Validate cart is not empty
    // 3. Call salesforceClient.checkout()
    // 4. Return result
  }
}
```

**SRP**: `CartService` orchestrates. That's it. No HTTP parsing, no Map operations, no date math. If it starts doing those things, we've violated SRP and made testing harder.

**DIP**: Everything comes through the constructor as interfaces. No `new InMemoryRepository()` inside `CartService`. Makes testing trivial—just pass in mocks.

**Expiry handling**: `SalesforceCartClient.isContextValid()` is the source of truth. It throws `CartExpiredError` if expired. No separate expiry manager, no duplicate logic. One place to check, one place to fix if it's wrong.

### Expiry Handling

Here's the thing about expiry: it needs to be authoritative. One place checks it, one place decides if it's expired. That place is `SalesforceCartClient.isContextValid()`.

`CartService` calls it, and if it throws `CartExpiredError`, we handle it. No separate expiry manager (tried that, it was redundant). No checking expiry in three different places (seen that, it was a mess).

The client uses `IExpiryStrategy` internally (like `FixedTtlStrategy`), but the client is the single source of truth. This matches how real Salesforce works—the client knows when contexts expire, not some separate service.

### IExpiryStrategy

```typescript
interface IExpiryStrategy {
  isExpired(expiresAt: Date, now: Date): boolean;
}
```

Used by `SalesforceCartClient` to determine expiry. Example: `FixedTtlStrategy` with 15-minute TTL.

### ICartRepository

```typescript
interface ICartRepository {
  save(cart: Cart): Promise<void>;
  findById(cartId: string): Promise<Cart | null>;
  saveContext(context: CartContext): Promise<void>;
  findContextById(contextId: string): Promise<CartContext | null>;
}
```

In-memory storage interface. Allows swapping to Redis/database later without changing `CartService`.

## Data Models

### CartContext

```typescript
interface CartContext {
  contextId: string;
  createdAt: Date;
  expiresAt: Date; // createdAt + TTL
}

function isContextExpired(
  context: CartContext,
  now: Date = new Date()
): boolean {
  return context.expiresAt < now;
}
```

**Design**: `cartId` equals `contextId` for simplicity—they're the same value. API responses only include `cartId` to keep the interface thin. `contextId` is internal implementation detail.

**Design decision**: `cartId` equals `contextId`. They're the same thing.

I know—could we have separate IDs? Sure. But They're the same value from Salesforce. Maintaining two IDs means keeping them in sync, which means bugs when they drift. Not worth it.

- Client sends `cartId` in the `x-cart-id` header
- Internally we call it `contextId` when talking to Salesforce (semantic clarity)
- But they're the same string value
- API only exposes `cartId`—`contextId` is an implementation detail

Simple is better. So kept it like this

### CartItem

Represents an item in the cart.

```typescript
interface CartItem {
  itemId: string; // Product identifier
  name: string; // Product name (for display)
  quantity: number; // Quantity (must be > 0)
  price: number; // Unit price (must be >= 0)
  chargeType?: "one_time" | "recurring"; // Optional: enables telecom summary computation
  addedAt?: Date; // Optional: when item was added (for analytics)
}
```

**Design decision**: `addedAt` is optional.

Do we need it? Maybe. Is it required for the core flow? No. So it's optional. If we need it later, we can make it required. But right now, YAGNI applies—we're not building features we don't need yet.

### Cart

Represents the complete cart state.

```typescript
interface Cart {
  cartId: string; // Cart identifier (equals contextId internally, but only cartId is exposed in API)
  items: CartItem[]; // Array of cart items
  totalItems: number; // Computed: sum of all item quantities
  lastModified: Date; // Last update timestamp
}
```

**Design decision**: `totalItems` is computed, not stored.

I've seen systems store `totalItems` and keep it in sync with the items array. That's a recipe for bugs. What happens when you add an item but forget to update `totalItems`? Or when you remove an item but the total doesn't change? Been there, debugged that.

- Single source of truth: the items array
- Compute `totalItems` on demand: `items.reduce((sum, item) => sum + item.quantity, 0)`
- Always accurate, no sync issues
- Performance? For typical cart sizes (dozens of items, not thousands), this is fast enough

Could we cache it? Sure. But then we need to invalidate the cache when items change. More code, more bugs, minimal benefit. Not worth it.

## Context Expiry Strategy

**Detection**: Check expiry before every operation. Fail fast. `CartService` calls `salesforceClient.isContextValid()`, and if it throws `CartExpiredError`, we handle it. No point doing work if the context is already dead.

**Behavior**: Expired cart? Return 404 with error code 3001. Don't try to be clever and auto-recover—let the client decide. I've seen systems try to "helpfully" create a new cart when one expires, and users lose their items. Not helpful.

**Authority**: `SalesforceCartClient.isContextValid()` is the source of truth. It uses `IExpiryStrategy` (like `FixedTtlStrategy`) to check, but the client makes the call. One place, one responsibility.

**Test Double**: This is critical—the test double MUST match real Salesforce. Same TTL (15 minutes), same expiry behavior, same errors. I've seen tests pass because the mock didn't expire correctly, then production breaks. Don't let that happen.

## Error Handling Strategy

### Error Codes Catalog

Error codes are grouped by domain ranges:

**1001-1999: Validation Errors**

- 1001: Invalid quantity (needs to be a positive integer)
- 1002: Reserved (not used—no catalog validation per constraints)
- 1003: Invalid price (needs to be non-negative)
- 1004: Missing required field (x-cart-id header or itemId/name/quantity/price)
- 1005: Invalid itemId format

**2001-2999: Cart Operation Errors**

- 2001: Item not in cart (trying to remove non-existent item)
- 2002: Duplicate item addition (if idempotency behavior changes)
- 2003: Quantity exceeds limit (if max quantity rules added)

**3001-3999: Context/Expiry Errors**

- 3001: Cart expired (context TTL exceeded) → Create new cart
- 3002: Invalid context (contextId doesn't exist or malformed) → Create new cart
- 3003: Context creation failed (if retry logic added)

**4001-4999: Checkout Errors**

- 4001: Empty cart (cannot checkout with no items) → Add items before checkout
- 4002: Invalid cart state (if state machine added)
- 4003: Checkout validation failed (if item availability checks added)

**404 vs 410**: We use 404 for expired contexts. Yeah, 410 Gone is more semantically correct, but 404 is what everyone understands. The error message says "cart expired" anyway, so the semantics are clear.

## Implementation Guidelines

### Dependency Injection

**Requirement**: All dependencies are injected via constructor.

**Pattern**: Manual DI or simple container. Avoid heavy DI frameworks for this project.

**Example**:

```typescript
// Manual DI
const salesforceClient = new SalesforceCartClientTestDouble(
  new FixedTtlStrategy(15 * 60 * 1000) // TTL strategy passed to client
);
const repository = new InMemoryCartRepository();
const cartService = new CartService(salesforceClient, repository);
```

**Why constructor injection**: Because I've debugged code where dependencies were hidden in static methods or service locators. Constructor injection makes dependencies obvious. You look at the constructor, you see what it needs. Simple.

### Pure Functions

Use pure functions for validation, transformations, and computations.

**Where to use**:

- Input validation: `validateCartItem(item: CartItem): ValidationResult`
- Computations: `calculateTotal(items: CartItem[]): number`
- Transformations: `toApiResponse(cart: Cart): CartResponse`

**Why**: Pure functions are testable (no mocks needed), predictable (same input = same output), and easy to reason about (no side effects). I've debugged enough stateful validation logic to appreciate this.

**Example**:

```typescript
function calculateTotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}
```

### TypeScript Strict Mode

**Requirement**: Enable TypeScript strict mode in `tsconfig.json`.

**Why**: TypeScript strict mode catches bugs at compile time. I've spent too many hours debugging "undefined is not a function" in production. Strict mode prevents that. Worth the extra type annotations.

### In-Memory Store

**Pattern**: Map-based store with clear `ICartRepository` interface.

**Implementation**:

```typescript
class InMemoryCartRepository implements ICartRepository {
  private carts = new Map<string, Cart>();
  private contexts = new Map<string, CartContext>();

  async save(cart: Cart): Promise<void> {
    this.carts.set(cart.cartId, cart);
  }

  async findById(cartId: string): Promise<Cart | null> {
    return this.carts.get(cartId) || null;
  }
}
```

**Why this approach**:

- Simple and fast for in-memory requirement
- Clear interface lets us swap to Redis/database later
- No external dependencies

**Future**: When we need persistence, we'll implement `RedisCartRepository` or `DatabaseCartRepository` that implements `ICartRepository`. `CartService` won't need to change—that's the point of the interface. I've done this migration before, and having the interface makes it painless.

## Personal Architectural Judgments

I've made some choices here. Not because they're "best practices" (whatever that means), but because they solve real problems I've encountered:

**Why NOT full repository pattern**: We're using a Map in memory. Do we need Unit of Work? Query abstractions? No. A simple interface with save/find methods is enough. If we move to Redis later, we'll implement the same interface. Full repository pattern would be overkill—I've seen teams over-engineer this and regret it.

**Why NOT event sourcing**: Event sourcing is cool. I've built systems with it. But for cart CRUD? No way. You'd need event storage, replay logic, snapshots, event versioning... all for operations that are basically "add item" and "remove item." The complexity doesn't pay off. We don't need audit trails or time-travel debugging here.

**Why NOT CQRS**: CQRS makes sense when reads and writes have wildly different requirements. Like, millions of reads, thousands of writes, different data shapes. We don't have that. A single model works fine. Adding CQRS would double the codebase for no benefit.

**Why explicit context management**: Salesforce contexts expire. That's a fact. I've seen teams try to hide this with auto-renewal or background refresh. It always causes problems—users lose items, carts get duplicated, state gets confused. Better to be explicit: "Your cart expired, here's what happened, you decide what to do next."

**Why in-memory backup**: We keep a copy of the cart in memory. Why? Because Salesforce can be slow (network calls), and we want fast reads. Also makes debugging easier—we can inspect the in-memory state. The trade-off is keeping two sources in sync, but we're careful about that. Worth it.

**Why no auto-recovery**: When a cart expires, we return an error. The client decides: create new cart? Restore items? Show error message? This matches how Salesforce works, and it gives clients control. I've seen systems try to "helpfully" auto-recover, and users end up confused or losing data. Not worth it.

## Summary

This architecture prioritizes clarity, testability, and pragmatism. Not perfection—pragmatism. Each component has a clear job, dependencies are abstracted (so we can test), and we avoid over-engineering while leaving room to extend where it matters.

The design is intentionally thin. We're not trying to hide Salesforce's behavior or build a perfect abstraction. We're providing a clean HTTP interface while making Salesforce's quirks (like context expiry) explicit and manageable. That's the goal.
