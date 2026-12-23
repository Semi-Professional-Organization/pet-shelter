# Example Simplifications

## Example 1: Flatten Nested Conditionals in a Service

### Before
```typescript
// CollectionService
export class CollectionService {
  processExchange(
    collectionId: string,
    lineItemId: string,
    quantity: number
  ): Observable<ExchangeResult> {
    if (collectionId) {
      if (this.collectionValidator.isValid(collectionId)) {
        if (quantity > 0) {
          return this.exchangeApi.create({
            collectionId,
            lineItemId,
            quantity,
          });
        } else {
          return throwError(() => new Error("Quantity must be positive"));
        }
      } else {
        return throwError(() => new Error("Invalid collection"));
      }
    } else {
      return throwError(() => new Error("Collection ID required"));
    }
  }
}
```

### Analysis
- **Safe to simplify:** Guards are all fail-fast, no shared logic to extract
- **Issue:** Pyramid of doom hides happy path
- **Approach:** Guard clauses + explicit error messages

### After
```typescript
export class CollectionService {
  processExchange(
    collectionId: string,
    lineItemId: string,
    quantity: number
  ): Observable<ExchangeResult> {
    if (!collectionId) {
      return throwError(() => new Error("Collection ID required"));
    }

    if (!this.collectionValidator.isValid(collectionId)) {
      return throwError(() => new Error("Invalid collection"));
    }

    if (quantity <= 0) {
      return throwError(() => new Error("Quantity must be positive"));
    }

    return this.exchangeApi.create({
      collectionId,
      lineItemId,
      quantity,
    });
  }
}
```

### Why This Is Better
- Happy path (API call) is immediately visible when guards pass
- Each guard is a single reason to reject (single responsibility)
- Easier to add additional validation (just add another guard)
- No nested returns to track

---

## Example 2: Extract Domain-Named Rules Instead of Generic Helpers

### Before
```typescript
// inventory.component.ts
// Multiple places checking the same condition

if (item.stock > item.reorderLevel && item.stock < item.reorderLevel * 2) {
  messageService.warn(`${item.name} is running low`);
}

// Later in the same file
if (item.stock > item.reorderLevel && item.stock < item.reorderLevel * 2) {
  this.lowStockItems.push(item);
}

// In another component
const warning = items
  .filter(i => i.stock > i.reorderLevel && i.stock < i.reorderLevel * 2)
  .map(i => `${i.name} is low`);
```

### Analysis
- **Safe to simplify:** Same rule, different uses
- **Issues:** Repeated complex condition, unclear intent
- **Approach:** Extract domain-named rule function

### After
```typescript
// inventory.service.ts or shared-rules.ts
export function isLowStock(item: InventoryItem): boolean {
  return item.stock > item.reorderLevel && item.stock < item.reorderLevel * 2;
}

// inventory.component.ts
if (isLowStock(item)) {
  messageService.warn(`${item.name} is running low`);
}

if (isLowStock(item)) {
  this.lowStockItems.push(item);
}

// In another component
const warnings = items
  .filter(isLowStock)
  .map(i => `${i.name} is low`);
```

### Why This Is Better
- Business rule has a name that documents intent
- Single place to update the threshold logic
- Type-safe: if InventoryItem shape changes, compiler warns everywhere
- Reusable across multiple components
- Clear that all three places enforce the same rule

---

## Example 3: Deduplicate Object Construction with a Helper

### Before
```typescript
// prescription.component.ts
onCreateDraft() {
  const draft = {
    prescriptionId: null,
    customerId: this.selectedCustomer.id,
    staffId: this.authService.currentUser.id,
    odSphere: null,
    odCylinder: null,
    odAxis: null,
    osSphere: null,
    osCylinder: null,
    osAxis: null,
    add: null,
    status: "draft",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  this.prescriptionService.save(draft);
}

onCreatePending() {
  const pending = {
    prescriptionId: null,
    customerId: this.selectedCustomer.id,
    staffId: this.authService.currentUser.id,
    odSphere: null,
    odCylinder: null,
    odAxis: null,
    osSphere: null,
    osCylinder: null,
    osAxis: null,
    add: null,
    status: "pending",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  this.prescriptionService.save(pending);
}
```

### Analysis
- **Safe to simplify:** Invariant fields are identical, only `status` differs
- **Issues:** Lots of duplication, mutations to all fields must be updated in two places
- **Approach:** Extract a factory helper

### After
```typescript
// In prescription.component.ts
private createPrescription(
  status: PrescriptionStatus = "draft"
): Prescription {
  const now = new Date();
  return {
    prescriptionId: null,
    customerId: this.selectedCustomer.id,
    staffId: this.authService.currentUser.id,
    // Refraction fields default to null (empty/not-yet-examined)
    odSphere: null,
    odCylinder: null,
    odAxis: null,
    osSphere: null,
    osCylinder: null,
    osAxis: null,
    add: null,
    status,
    createdAt: now,
    updatedAt: now,
  };
}

onCreateDraft() {
  this.prescriptionService.save(this.createPrescription("draft"));
}

onCreatePending() {
  this.prescriptionService.save(this.createPrescription("pending"));
}
```

### Why This Is Better
- Single source of truth for default/invariant fields
- Adding a new field to Prescription only needs to be added once
- Intent is clearer: you're creating a prescription with a given status
- Future default values (e.g., `examiner: this.authService.currentUser.id`) are added in one place

---

## Example 4: Avoid Premature Extraction

### Before
```typescript
// user-profile.component.ts
protected formatPhone(phone: string): string {
  return phone.replace(/(\d{4})(\d{4})$/, "$1 $2");
}

protected formatEmail(email: string): string {
  return email.trim().toLowerCase();
}
```

### Analysis
- **Not safe to extract yet:** Only one call site each, local to component, formatting rules are UI-specific
- **Future risk:** Email formatting might diverge (add validation, strip +tags, etc.)
- **What not to do:** Extract to a shared `format-utils.ts` with `formatPhone()` and `formatEmail()`

### Guidance
- Keep them in the component
- If a second feature truly needs phone formatting with exact same semantics, extract then
- Don't create utility libraries for single-use functions

---

## Example 5: Delete Dead Code Without Adding

### Before
```typescript
// sales.service.ts
createOrder(order: Order): Observable<OrderResponse> {
  const timestamp = new Date(); // not used
  const validationErrors = this.validate(order); // result not used

  return this.orderApi.post(order).pipe(
    tap(() => {
      // unreachable: all errors are caught by catchError below
      console.error("Order creation failed");
    }),
    catchError(err => {
      this.notify.error(err.message);
      return throwError(() => err);
    })
  );
}
```

### Analysis
- **Safe to delete:** Variables are truly unused, code is unreachable
- **Approach:** Remove without replacing

### After
```typescript
createOrder(order: Order): Observable<OrderResponse> {
  return this.orderApi.post(order).pipe(
    catchError(err => {
      this.notify.error(err.message);
      return throwError(() => err);
    })
  );
}
```

### Why This Is Better
- Reduced surface area = less to maintain
- Reader is not confused by unused variables
- No ambiguity about intent (is `timestamp` used somewhere else? — answer: no, it's gone)
