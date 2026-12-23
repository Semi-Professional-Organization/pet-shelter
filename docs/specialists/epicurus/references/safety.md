# Non-Brittle Heuristics

## Semantic Safety Rules

### Rule 1: Preserve semantics exactly

Do not simplify checks unless the domain meaning is identical.

**Unsafe rewrite:**
```typescript
// Original
if (value !== null && value !== undefined && value !== "") {
  process(value);
}

// Unsafe simplification (changes semantics)
if (value) {
  process(value);
}
```

**Why unsafe:** `0`, `false`, and `""` may have different business meaning. In validations, `0` is often valid. In stock checks, `false` is distinct from "no data".

**Safe rewrite (when you know semantics):**
```typescript
// If you've verified that values 0, false, and "" are all invalid
function hasValidInput(value: unknown): boolean {
  return Boolean(value);
}

if (hasValidInput(value)) {
  process(value);
}
// OR: if the domain allows, use a type guard instead
if (typeof value === "string" && value.length > 0) {
  process(value);
}
```

---

## Lookup Objects: When to Use and Avoid

### Use lookup objects only when:
1. Keys are **stable and finite** (e.g., status codes, role names)
2. Behavior is **data selection**, not procedural flow
3. **Missing keys are handled explicitly**

**Good use case:**
```typescript
// Status labels are stable; won't change per business rule
const statusLabels: Record<OrderStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  completed: "Completed",
};

function getStatusLabel(status: OrderStatus): string {
  return statusLabels[status] ?? "Unknown";
}
```

### Avoid lookup objects when:
1. Keys are **ambiguous or likely to expand** ("user", "admin", "super-admin", "viewer" — what's next?)
2. Behavior has **procedural logic** (computation, side effects, conditional branching)
3. Code is **file-local and unique** (extract to a domain-named helper instead)

**Bad use case (too early to abstract):**
```typescript
// Anti-pattern: premature lookup
const handlers = {
  approve: (order) => { /* 5 lines */ },
  reject: (order) => { /* 5 lines */ },
  escalate: (order) => { /* 5 lines */ },
};

order.handler = handlers[order.state];
order.handler(order);
```

**Better (use domain-named functions until the pattern is clear):**
```typescript
function processApproval(order: Order) { /* ... */ }
function processRejection(order: Order) { /* ... */ }
function processEscalation(order: Order) { /* ... */ }

if (order.state === "pending-approval") processApproval(order);
else if (order.state === "pending-rejection") processRejection(order);
else if (order.state === "escalated") processEscalation(order);
```

---

## Shared Helpers: When to Extract

### Extract a shared helper only when:
1. **At least two call sites** truly share the same semantics (not just similar code)
2. **Helper name is domain-specific**, not `handleX`, `processY`, `formatZ`
3. **Helper reduces mental load**, not just lines (readers don't need to scroll to understand)

**Good (shared, domain-named):**
```typescript
// Two unrelated places both check if user can modify orders
function canModifyOrder(user: User, order: Order): boolean {
  return user.role === "admin" || (user.id === order.createdBy && order.status === "draft");
}

// In approval service
if (canModifyOrder(user, order)) approveOrder(order);

// In edit service
if (canModifyOrder(user, order)) saveChanges(order);
```

**Bad (single-call-site, generic name):**
```typescript
// Extracted but only used once, name is vague
function validateInput(data: unknown): boolean {
  return typeof data === "object" && data !== null && "id" in data;
}

if (validateInput(payload)) process(payload);
```

---

## Optional Chaining and Nullish Coalescing

### Use optional chaining (?.) and nullish coalescing (??) only when:
1. They **preserve the original fallback behavior exactly**
2. `null` and `undefined` are **intentionally grouped**

**Safe use:**
```typescript
// Original: explicit null/undefined check
if (user !== null && user !== undefined) {
  return user.preferences?.theme ?? "light";
}

// Safe rewrite: groups null and undefined, handles nullish coalescing
return user?.preferences?.theme ?? "light";
```

**Unsafe use:**
```typescript
// Original: explicit check for truthy (includes 0, false, "")
if (order.quantity) {
  applyDiscount(order);
}

// UNSAFE rewrite: changes semantics
if (order.quantity ?? true) {
  applyDiscount(order);
}
// Now 0 quantities also get discounts!
```

---

## Delete Code Aggressively

### Delete code when:
1. It has **no callers** (dead code, unreachable branches)
2. A branch is **unreachable by type or invariant** (type guards make it impossible)
3. A variable **only renames a single obvious expression** and does not aid clarity

**Good deletion:**
```typescript
// Before: dead variable and unreachable code
function process(data: SafeData) {
  const temp = data.validate(); // not used

  if (typeof data === 'string') { // data is SafeData, never string
    return parseString(data);
  }

  return data.value;
}

// After: removed dead code
function process(data: SafeData) {
  return data.value;
}
```

**Avoid deletion when:**
```typescript
// Do NOT delete just because it's a one-liner
// The variable documents intent
const isValidRange = value >= min && value <= max;
if (isValidRange) {
  applyFilter(value);
}

// This is clearer than:
if (value >= min && value <= max) {
  applyFilter(value);
}
```

---

## Duplication: Stable vs Divergent

### Duplicate code is only a problem when the duplication is **stable**

**Stable duplication (safe to extract):**
```typescript
// Same logic, same tools, same use case going forward
const user1 = new User({ name: "Alice", role: "admin", createdAt: now });
const user2 = new User({ name: "Bob", role: "admin", createdAt: now });
```

Extract: `const createAdmin = (name: string) => new User({ name, role: "admin", createdAt: now });`

**Divergent duplication (avoid premature extraction):**
```typescript
// Order creation for sales
const order = {
  customerId,
  items,
  status: "draft",
  createdAt: now,
};

// Order creation for POs
const poOrder = {
  supplierId,
  items,
  status: "open",
  createdAt: now,
};
```

Do **not** extract yet. `customerId` vs `supplierId`, `"draft"` vs `"open"` — these will diverge. Extract only when you're sure the logic is unified long-term.

---

## Control Flow

### Simpler control flow beats denser syntax

**Good (clear intent, early exit):**
```typescript
function validate(order: Order): ValidationError | null {
  if (!order.items || order.items.length === 0) {
    return { field: "items", message: "At least one item required" };
  }

  if (order.total < 0) {
    return { field: "total", message: "Total cannot be negative" };
  }

  for (const item of order.items) {
    if (item.quantity < 1) {
      return { field: `items[${item.id}]`, message: "Quantity must be at least 1" };
    }
  }

  return null;
}
```

**Avoid (dense, multi-stage, hides errors):**
```typescript
function validate(order: Order): ValidationError | null {
  return (
    !order.items?.length ? { field: "items", message: "..." } :
    order.total < 0 ? { field: "total", message: "..." } :
    order.items.some(item => item.quantity < 1) ?
      { field: `items[${order.items.find(i => i.quantity < 1)?.id}]`, message: "..." } :
    null
  );
}
```

Why: Ternary chains become unreadable. Early exits are clearer. Loop with early return is clearer than chained array methods.
