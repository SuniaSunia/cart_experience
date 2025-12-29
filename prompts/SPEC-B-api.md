# SPEC-B: API Contracts

## Constraints

- **Runtime**: Node.js 20+
- **Language**: TypeScript (strict mode)
- **Storage**: In-memory only (no database)
- **Salesforce**: Test double implementation (no real Salesforce calls)
- **Testing**: Unit tests for critical paths
- **Framework**: Minimal HTTP framework (e.g., Express)

## API Overview

RESTful interface for cart operations, wrapping Salesforce cart functionality with telecom-specific enhancements.

**Base Path**: `/api/v1` (versioning in path allows future versions without breaking clients)

**Content Type**: `application/json` for all requests/responses

**HTTP Status Codes**:

- `200 OK`: Successful operation
- `400 Bad Request`: Client error (validation, business rule violation)
- `404 Not Found`: Resource not found (expired context, missing cart)
- `500 Internal Server Error`: Unhandled errors (returns errorCode 9001)

## Cart Identification

Cart identification uses `x-cart-id` header. Internally, `cartId` equals `contextId` (same value), but API responses only include `cartId`.

**Header Requirements**:

| Endpoint                          | `x-cart-id` Header | Missing Header   | Invalid Header   |
| --------------------------------- | ------------------ | ---------------- | ---------------- |
| POST /api/v1/cart/items           | Optional           | Creates new cart | Creates new cart |
| GET /api/v1/cart                  | Required           | 400 / 1004       | 404 / 3002       |
| DELETE /api/v1/cart/items/:itemId | Required           | 400 / 1004       | 404 / 3002       |
| POST /api/v1/cart/checkout        | Required           | 400 / 1004       | 404 / 3002       |

**Expired cartId**:

- POST /cart/items: Creates new cart (forgiving behavior)
- GET/DELETE/checkout: Returns 404 / 3001 (strict behavior)

## Endpoints

### POST /api/v1/cart/items

Adds an item to the cart. Creates cart context automatically if none exists.

**Headers**: `x-cart-id` (optional)

**Request**:

```json
{
  "itemId": "device-iphone-15-pro",
  "name": "iPhone 15 Pro",
  "quantity": 1,
  "price": 1299.99,
  "chargeType": "one_time"
}
```

**Request Schema**:

```typescript
interface AddItemRequest {
  itemId: string; // Required: no catalog validation—accepts any itemId
  name: string; // Required
  quantity: number; // Required: positive integer (> 0)
  price: number; // Required: non-negative (>= 0)
  chargeType?: "one_time" | "recurring"; // Optional: enables telecom summary
}
```

**Validation Rules**:

- `itemId`: Required, non-empty string
- `name`: Required, non-empty string
- `quantity`: Required, positive integer (> 0)
- `price`: Required, non-negative number (>= 0)
- `chargeType`: Optional, must be "one_time" or "recurring" if provided

**Response** (200 OK):

```json
{
  "cartId": "cart-abc123",
  "items": [
    {
      "itemId": "device-iphone-15-pro",
      "name": "iPhone 15 Pro",
      "quantity": 1,
      "price": 1299.99,
      "chargeType": "one_time",
      "addedAt": "2024-01-15T10:30:00Z"
    }
  ],
  "summary": {
    "totalItems": 1,
    "subtotal": 1299.99,
    "tax": 0,
    "discounts": 0,
    "total": 1299.99
  },
  "expiresAt": "2024-01-15T10:45:00Z",
  "lastModified": "2024-01-15T10:30:00Z"
}
```

**Behavior**:

- Missing/invalid `x-cart-id` → Creates new cart automatically (forgiving)
- Expired cart → Creates new cart automatically (forgiving)
- Existing item → Sets quantity to provided value (idempotent, not incremented)

**Error Responses**:

- **400**: Validation error (1001: quantity, 1003: price, 1004: missing field, 1005: invalid chargeType)

**Note**: Expired or invalid cartId does not return an error—it creates a new cart automatically (forgiving behavior).

### DELETE /api/v1/cart/items/:itemId

Removes an item from the cart.

**Headers**: `x-cart-id` (required)

**Path Parameters**: `itemId` (required)

**Response** (200 OK): Same schema as POST /cart/items

**Behavior**:

- Missing header → 400 / 1004
- Invalid/unknown cartId → 404 / 3002
- Expired cart → 404 / 3001
- Item not in cart → 400 / 2001 (business error, not idempotent)

**Error Responses**:

- **400**: Item not in cart (2001), missing header (1004)
- **404**: Cart expired (3001), invalid context (3002)

### GET /api/v1/cart

Retrieves current cart state.

**Headers**: `x-cart-id` (required)

**Response** (200 OK):

```json
{
  "cartId": "cart-abc123",
  "items": [
    {
      "itemId": "device-iphone-15-pro",
      "name": "iPhone 15 Pro",
      "quantity": 1,
      "price": 1299.99,
      "chargeType": "one_time",
      "addedAt": "2024-01-15T10:30:00Z"
    },
    {
      "itemId": "plan-unlimited-5g",
      "name": "Unlimited 5G Plan",
      "quantity": 1,
      "price": 85.0,
      "chargeType": "recurring",
      "addedAt": "2024-01-15T10:31:00Z"
    }
  ],
  "summary": {
    "totalItems": 2,
    "subtotal": 1384.99,
    "tax": 0,
    "discounts": 0,
    "total": 1384.99,
    "estimatedMonthlyTotal": 85.0,
    "oneTimeCharges": 1299.99,
    "recurringCharges": 85.0
  },
  "expiresAt": "2024-01-15T10:45:00Z",
  "lastModified": "2024-01-15T10:31:00Z"
}
```

**Behavior**:

- Missing header → 400 / 1004
- Invalid/unknown cartId → 404 / 3002
- Expired cart → 404 / 3001
- Empty cart → Returns 200 with empty items array

**Error Responses**:

- **400**: Missing header (1004)
- **404**: Cart expired (3001), invalid context (3002)

### POST /api/v1/cart/checkout

Validates and finalizes cart for checkout.

**Headers**: `x-cart-id` (required)

**Response** (200 OK):

```json
{
  "status": "success",
  "message": "Checkout completed successfully.",
  "cartId": "cart-abc123"
}
```

**Response Schema**:

```typescript
interface CheckoutResponse {
  status: "success";
  message: string;
  cartId: string;
  orderId?: string; // Optional: not generated in this implementation
}
```

**Validation**:

- Requires `x-cart-id` header
- Cart must not be empty
- Cart context must be valid (not expired)
- No catalog validation (per constraints)

**Behavior**: Validates cart state. Returns success if validation passes. Order creation handled by separate service.

**Error Responses**:

- **400**: Empty cart (4001), missing header (1004)
- **404**: Cart expired (3001), invalid context (3002)

## Request/Response Schemas

### CartItem

```typescript
interface CartItem {
  itemId: string;
  name: string;
  quantity: number; // > 0
  price: number; // >= 0
  chargeType?: "one_time" | "recurring";
  addedAt?: string; // ISO 8601 timestamp (optional)
}
```

### CartSummary

```typescript
interface CartSummary {
  totalItems: number; // Required: sum of quantities
  subtotal: number; // Required: sum before tax/discounts
  tax?: number; // Reserved: currently 0, not implemented
  discounts?: number; // Reserved: currently 0, not implemented
  total: number; // Required: subtotal + tax - discounts
  estimatedMonthlyTotal?: number; // Optional: telecom recurring charges
  oneTimeCharges?: number; // Optional: telecom upfront costs
  recurringCharges?: number; // Optional: telecom monthly costs
}
```

**Computation Rules**:

- `totalItems = sum(items.map(i => i.quantity))`
- `subtotal = sum(items.map(i => i.price * i.quantity))`
- `total = subtotal + (tax || 0) - (discounts || 0)`
- `estimatedMonthlyTotal = sum(items where chargeType === "recurring", map(i => i.price * i.quantity))`
- `oneTimeCharges = sum(items where chargeType === "one_time", map(i => i.price * i.quantity))`
- `recurringCharges = sum(items where chargeType === "recurring", map(i => i.price * i.quantity))`

**Note**: Telecom fields computed from items with `chargeType` set. Items without `chargeType` excluded from telecom calculations.

## Error Response Format

All errors follow consistent format:

```typescript
interface ErrorResponse {
  error: string; // Error type/category
  errorCode: string; // 4-digit code for programmatic handling
  message: string; // Human-readable message
}
```

**Example**:

```json
{
  "error": "Cart expired",
  "errorCode": "3001",
  "message": "Your cart has expired. Please start a new cart."
}
```

## Error Codes Catalog

Grouped by domain:

### 1001-1999: Validation Errors

- **1001**: Invalid quantity (must be positive integer)
- **1002**: Reserved (no catalog validation)
- **1003**: Invalid price (must be non-negative)
- **1004**: Missing required field (x-cart-id or itemId/name/quantity/price)
- **1005**: Invalid chargeType (must be "one_time" or "recurring" if provided)

### 2001-2999: Cart Operation Errors

- **2001**: Item not in cart (trying to remove non-existent item)
- **2002-2003**: Reserved

### 3001-3999: Context/Expiry Errors

- **3001**: Cart expired (context TTL exceeded)
- **3002**: Invalid context (contextId doesn't exist or malformed)
- **3003**: Reserved

### 4001-4999: Checkout Errors

- **4001**: Empty cart (cannot checkout with no items)
- **4002-4003**: Reserved

### 9001-9999: System Errors

- **9001**: Unhandled error (unexpected exception, returns 500)

## Edge Cases & Behaviors

**First Item Addition**: Automatically creates cart context.

**Context Expiry**:

- POST /cart/items: Expired cart creates new cart (forgiving)
- GET/DELETE/checkout: Expired cart returns 404 / 3001 (strict)

**Empty Cart**: Valid state. GET /cart returns 200 with empty items array, not 404.

**Duplicate Item Addition**: Updates quantity (idempotent). Sets quantity to provided value, doesn't increment.

**Invalid Item Removal**: Returns 400 / 2001 (business error), not 200.

**Concurrent Modifications**: Not handled in v1.

## Testing Requirements

### Unit Tests

**Critical paths**:

1. Cart operations: Add item, remove item, get cart
2. Context expiry: Expired context detection, error handling
3. Validation: Input validation, error responses
4. Summary computation: Totals, telecom fields calculation

**Example test cases**:

- Adding item creates context if none exists
- Adding duplicate item updates quantity (sets, doesn't increment)
- Removing non-existent item returns 400 / 2001
- Expired context returns 404 / 3001 on all operations
- Empty cart returns 200 (not 404)
- Summary totals computed correctly

### Test Double Requirements

`SalesforceCartClient` test double must:

- Match real Salesforce behavior (especially expiry)
- **Authoritative expiry**: `isContextValid()` is single source of truth—throws `CartExpiredError` if expired
- Return realistic response structures
- Throw errors in same conditions as real Salesforce
- Be fully substitutable (LSP compliance)

## Summary

Clean RESTful interface with consistent error handling and domain-specific error codes. Cart summary includes telecom-specific fields for billing clarity. Design balances convenience (auto-context creation) with clear errors. Built to extend as requirements change—start simple, add complexity only when needed.

