# Telecom Cart Experience API

Thin Experience API for a telecom cart built on top of Salesforce's non-persistent cart context. Think of it as a lightweight wrapper that translates HTTP requests into Salesforce cart operations, with some telecom-specific enhancements for billing clarity.

## What This Is

A thin translation layer—doesn't try to hide Salesforce's behavior or build complex abstractions. Provides a clean HTTP interface while making things like context expiry explicit and manageable.

## Setup

```bash
npm install
npm run build
```

## Run

```bash
npm start          # Production
npm run dev        # Development (auto-reload)
```

API available at `http://localhost:3000/api/v1`

## Test

```bash
npm test              # Run tests
npm run test:watch    # Watch mode
```

## API Endpoints

- **POST /api/v1/cart/items** - Add item (`x-cart-id` optional, auto-creates cart)
- **GET /api/v1/cart** - Get cart (`x-cart-id` required)
- **DELETE /api/v1/cart/items/:itemId** - Remove item (`x-cart-id` required)
- **POST /api/v1/cart/checkout** - Checkout (`x-cart-id` required, validates only)

For complete API docs, see `prompts/SPEC-B-api.md`.

## Error Codes

- **1001-1999**: Validation errors
- **2001-2999**: Cart operation errors
- **3001-3999**: Context/expiry errors
- **4001-4999**: Checkout errors
- **9001**: System errors

## Design Decisions & Trade-offs

**In-memory storage**: Simple and fast for the requirements. The `ICartRepository` interface means we can swap to Redis or a database later without changing `CartService`. No need for a full repository pattern here—that would be overkill.

**Test double**: Matches real Salesforce behavior exactly, especially expiry simulation. Fully substitutable, so swapping to a real client later is straightforward.

**No separate expiry manager**: `SalesforceCartClient.isContextValid()` is authoritative—throws `CartExpiredError` if expired. Keeps it simple and avoids having two sources of truth.

**Idempotent addition**: Sets quantity (doesn't increment). Makes the operation safe for network retries—calling it multiple times with the same values has no effect.

**Tax/discounts zero**: Reserved for future. Fields are present in the API but set to 0. Keeps the API structure ready without breaking existing clients.

**No orderId generation**: Checkout validates but doesn't create orders. Order creation involves payment, inventory, and other concerns that are out of scope here.

**Explicit context expiry**: Non-persistent contexts expire. Making it explicit prevents production surprises—developers understand what's happening and can handle it properly.

## Known Gaps

- Concurrent modifications not handled (acceptable for v1)
- No persistence layer (by design—in-memory only)
- No catalog/item validation (by design—accepts any itemId)
- Checkout validates only (no order creation)
- No authentication/authorization (out of scope)

## Architecture

- **HTTP Layer**: Express controller handles request/response
- **Business Logic**: `CartService` orchestrates operations
- **Salesforce Client**: Test double simulates Salesforce (15-minute context expiry)
- **Repository**: In-memory storage using Map-based structures

## Project Structure

```
src/          # Source code (models, interfaces, services, controller)
test/         # Unit tests
prompts/      # SPEC-A, SPEC-B, PROMPTS.md
```

## Specifications

Implementation follows two condensed specs:

- **SPEC-A** (`prompts/SPEC-A-architecture.md`): Architecture, SOLID principles, design patterns
- **SPEC-B** (`prompts/SPEC-B-api.md`): API contracts, endpoints, error codes

## License

ISC
