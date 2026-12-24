# Transformation Patterns

## Pattern 1: Flatten with Guard Clauses

Use when nested conditionals obscure the happy path.

**Before:**
```typescript
function submit(order: Order | null) {
  if (order) {
    if (order.items.length > 0) {
      if (!order.isLocked) {
        return save(order);
      }
    }
  }
  return null;
}
```

**After:**
```typescript
function submit(order: Order | null) {
  if (!order) return null;
  if (order.items.length === 0) return null;
  if (order.isLocked) return null;

  return save(order);
}
```

**Why:** Removes pyramid of doom. Reader sees happy path first, then exit conditions. Each guard is a single reason to reject.

---

## Pattern 2: Extract Stable Shared Construction

Use when multiple paths build the same object shape with only a few meaningful differences.

**Before:**
```typescript
const draft = {
  customerId,
  branchId,
  createdBy,
  status: "draft",
  lines,
};

const submitted = {
  customerId,
  branchId,
  createdBy,
  status: "submitted",
  lines,
};
```

**After:**
```typescript
function createOrder(status: "draft" | "submitted", lines: OrderLine[]) {
  return {
    customerId,
    branchId,
    createdBy,
    status,
    lines,
  };
}

const draft = createOrder("draft", lines);
const submitted = createOrder("submitted", lines);
```

**Why:** Single source of truth for invariant fields. Future field additions only need to be added once.

---

## Pattern 3: Replace Repeated Branching with Domain-Named Rule

Use when the same intent appears in multiple places.

**Before:**
```typescript
// Three different places in the codebase
if (user.role === "admin" || user.role === "manager") {
  // authorize action
}

// Later, in another file
if (user.role === "admin" || user.role === "manager") {
  // different action
}

// And in another service
if (["admin", "manager"].includes(user.role)) {
  // yet another action
}
```

**After:**
```typescript
// user-permissions.ts
export function canApproveOrders(role: UserRole): boolean {
  return role === "admin" || role === "manager";
}

// Now consistent everywhere
if (canApproveOrders(user.role)) {
  // action
}
```

**Why:** Centralizes the business rule. Future permission changes update one place. Name documents intent.

---

## Pattern 4: Keep the Loop When Loop is the Abstraction

Do not force array chains when mutation, early exit, or cost matters.

**Good (loop with early return):**
```typescript
function findActiveItem(items: Item[], id: string): Item | null {
  for (const item of items) {
    if (!item.active) continue;
    if (item.id === id) return item;
  }
  return null;
}
```

**Bad (forced chain, loses early exit):**
```typescript
function findActiveItem(items: Item[], id: string): Item | null {
  return items.filter(item => item.active).find(item => item.id === id) ?? null;
}
```

**Why:** Loop with `return` exits early. Chained methods process entire filtered array even after match is found.

---

## Pattern 5: Delete Dead Code

Unreachable code, unused variables, unused imports, and unused functions should be deleted without replacing.

**Before:**
```typescript
function processOrder(order: Order) {
  const timestamp = Date.now(); // never used
  const result = save(order);

  // unreachable due to early return above
  console.warn("Order processing skipped");

  return result;
}
```

**After:**
```typescript
function processOrder(order: Order) {
  return save(order);
}
```

**Why:** Reducing surface area reduces future maintenance burden.

---

## Pattern 6: Narrow Inputs with Typed Objects

Use typed objects when many parameters are logically one concept. But do not wrap parameters just to look modern.

**Before (bad: 6 parameters, unclear grouping):**
```typescript
function createOrder(
  customerId: string,
  branchId: string,
  createdBy: string,
  items: OrderLine[],
  notes: string,
  shippingAddress: string
) {
  // ...
}
```

**After (good: grouped by domain concept):**
```typescript
interface OrderInput {
  customer: { id: string };
  branch: { id: string };
  createdBy: string;
  items: OrderLine[];
  fulfillment: {
    notes: string;
    shippingAddress: string;
  };
}

function createOrder(input: OrderInput) {
  // ...
}
```

**Why:** Inputs map to domain concepts. Adding future fields is additive, not a new parameter. Type safety is better.

But **avoid** wrapping single-call-site parameters:
```typescript
// Bad: pointless wrapping for one call
interface ProcessInput { value: number; }
function process(input: ProcessInput) { ... }
process({ value: 42 });

// Good: just pass the parameter
function process(value: number) { ... }
process(42);
```
