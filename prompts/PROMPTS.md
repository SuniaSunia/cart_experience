# Prompt for Claude Code - Experience API Implementation

This is the main prompt file used with Claude Code for implementing the Experience API.

I followed the prompts in sequence

**Note**: When using this prompt, I did not paste the full content of SPEC-A and SPEC-B into the placeholders below for readability.

---

## Prompt 1: Decision Lock & Understanding

**Purpose**: Confirm Claude understands the specs before any coding. Forces explicit confirmation of key rules.

```
You are helping me implement a backend take-home assignment.

Hard constraints (must follow):
- Runtime: Node.js 20+
- Language: TypeScript with strict mode
- Minimal HTTP framework (Express preferred)
- No real Salesforce calls: implement a SalesforceCartClient test double
- No database: in-memory store only
- Keep the code small and cohesive; correctness and clarity over production polish
- Write unit tests for critical paths (and a few endpoint tests)
- Do not invent new endpoints, fields, error codes, or behaviors beyond the specs
- Specs below are the source of truth; do not change them unless I explicitly ask

Task for this message:
1) Read SPEC-A and SPEC-B fully.
2) Produce a short "Decision Lock" confirming the rules you will implement (no code yet).
3) List any remaining ambiguities you see (if none, explicitly say "no ambiguities found").

Do NOT generate code yet.

==== SPEC-A-architecture.md ====
[SPEC-A-architecture.md Content file here]

==== SPEC-B-api.md ====
[SPEC-B-api.md content file here]

```

---

## Prompt 2: Architecture & Structure

**Purpose**: I added this to catch structural issues early.
I treated decision local as final and this file related to get Claude to outline the file structure and key design decisions before implementation.

```
Great. Treat the Decision Lock as final.

Before generating code, outline the implementation structure:

1) File structure (src/ and tests/ directories):
   - List all files you'll create with brief purpose
   - Show the dependency flow between modules

2) Key design decisions:
   - How will you structure the SalesforceCartClient test double?
   - How will CartService handle the forgiving vs strict header behavior?
   - How will you compute telecom summary fields?
   - How will you handle expiry simulation in tests?

3) Testing strategy:
   - Which unit tests will you write?
   - Which API integration tests will you write?
   - How will you test expiry (fake timers or actual waits)?

Do NOT generate code yet. Just the structure and decisions.
```

---

## Prompt 3: Full Implementation

**Purpose**: Generate complete working code based on the confirmed decisions and structure.

```
Perfect. Now generate the complete working repository that implements SPEC-A and SPEC-B exactly.

Deliverables I need:
- src/ with implementation
- tests/ with unit tests + a small set of API tests
- README.md with setup/run/test commands + brief decisions/tradeoffs + known gaps
- package.json scripts: dev, build, start, test
- TypeScript strict mode in tsconfig.json
- Use Express + JSON middleware
- Use Jest + ts-jest and Supertest for HTTP tests

Implementation requirements:
- Follow SPEC-A for architecture, interfaces, and design patterns
- Follow SPEC-B for all API contracts, endpoints, request/response schemas, error codes, and validation rules
- The specs are the source of truth—implement them exactly as specified

Output format:
1) Show final file tree
2) Then print every file's full contents, grouped by file path.
Keep code readable and minimal.
```

---

## Prompt 4: Spec Compliance Audit

**Purpose**: Final verification that implementation matches specs exactly.

```
Before finalizing, run a strict spec compliance audit:

1) Review SPEC-B and create a checklist for each endpoint:
   - Required headers, request/response schemas, error codes, behavior rules

2) Review SPEC-A and verify:
   - Interfaces match (ISalesforceCartClient, IExpiryStrategy, ICartRepository)
   - Architecture layers and design patterns are followed
   - cartId vs contextId handling matches spec

3) Compare the checklists against your implementation.

4) If anything deviates from the specs, provide corrected code (full file content for changed files).

5) If everything matches, confirm "All checks pass - implementation matches specs."

Do not add new features. Only fix mismatches.
```

---

## Follow-up Prompts

Found the following issues after running Prompt-4 and those are fixed.

### Errors Found and Fixed in Prompt4

### Issue 1: Validation Error Code Mapping Logic

**Problem Found**: The validation error code mapping in `controller.ts` was incorrect. Missing required fields were not properly distinguished from invalid values.

**Original Issue**:

- Missing `quantity` field would incorrectly map to error code **1001** (invalid quantity) instead of **1004** (missing required field)
- Missing `price` field would incorrectly map to error code **1003** (invalid price) instead of **1004** (missing required field)
- The error handling logic didn't check if fields were missing vs invalid

**Root Cause**:
The `validateCartItem()` function in `utils.ts` didn't explicitly check for `undefined`/`null` values before validating types. When a field was missing, it would fail the type check and throw a generic validation error that was mapped incorrectly.

**Fix Applied**:

1. **Updated `validateCartItem()` in `src/utils.ts`**:

   - Added explicit checks for `undefined`/`null` before type validation
   - Throws `ValidationError` with message "is required" for missing fields
   - Throws specific validation messages for invalid values (e.g., "quantity must be a positive integer")

2. **Updated `handleError()` in `src/controller.ts`**:
   - Changed logic to check error message content to distinguish missing vs invalid
   - Missing fields (message contains "is required") → error code **1004**
   - Invalid quantity → error code **1001**
   - Invalid price → error code **1003**

**Result**: Error codes now correctly map according to SPEC-B:

- **1004**: Missing required field (itemId/name/quantity/price)
- **1001**: Invalid quantity (field exists but not a positive integer)
- **1003**: Invalid price (field exists but negative)
- **1005**: Invalid chargeType

**Files Changed**:

- `src/utils.ts` - Added missing field checks
- `src/controller.ts` - Fixed error code mapping logic

### Follow-up 2: Fix Issues

I found an issue: The GET /cart endpoint returns contextId in the response, but it should only return cartId.

Fixed this by removing contextId from all API responses. Only cartId should be exposed.

The fix:

- Updated the response transformation to exclude contextId
- Ensure all endpoints (GET, POST /cart/items, DELETE) only return cartId

---

### Follow-up 3: Add Missing Test Coverage

```
Add unit tests for the following scenarios:

1) POST /cart/items with expired cartId
   - Expected behavior: Creates new cart (forgiving behavior)
   - Should return new cartId in response

2) Cart summary calculation with mixed chargeType items
   - Expected behavior: Only items with chargeType included in telecom fields
   - Items without chargeType should be excluded from estimatedMonthlyTotal

Follow the existing test patterns in the codebase.

```

### Follow-up 4: Verify Edge Cases

```
Verify edge cases are handled properly and add tests for these edge cases:

1) Adding item with quantity 0 (should fail validation)
2) Adding item with negative price (should fail validation)
3) Removing item from empty cart (should return 400/2001)
4) Getting cart immediately after expiry (should return 404/3001)

There were couple changes related to these.

```
