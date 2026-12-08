# Security Specification — Bennett Hostel Ledger

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every student profile (`/users/{userId}`), transaction (`/users/{userId}/expenses/{expenseId}`), and monthly budget (`/users/{userId}/budgets/{budgetId}`) is strictly readable and writable only by the authenticated owner whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **No Cross-Student Enumeration**: Listing `/users` is forbidden (`allow list: if false`). Listing `/users/{userId}/expenses` and `/users/{userId}/budgets` requires both path ownership (`request.auth.uid == userId`) and field ownership (`resource.data.userId == request.auth.uid`).
3. **Referential Integrity (Master Gate)**: Transactions and budgets require an existing parent `/users/{userId}` document.
4. **Transaction Type, Payment Method & Category Coupling**:
   - `type` must be `'expense'` or `'income'`.
   - `paymentMethod` must be `'Cash'` or `'Online'`.
   - `category` must match the allowed list for the declared `type`.
   - Optional `customCategory` (1..40 chars) is allowed only when `category` is `'Others'` or `'Other Income'`.
5. **Backward Compatibility for Existing Data**: Existing documents created before `type` and `paymentMethod` were added remain readable under `/users/{userId}/expenses/{expenseId}` and can be updated cleanly to include `type`, `paymentMethod`, and `customCategory` without altering `userId` or `createdAt`.
6. **Immutable Ownership & Timestamps**: `uid` / `userId`, `createdAt`, and budget `monthKey` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
