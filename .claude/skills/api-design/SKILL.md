---
name: api-design
description: "Use when designing tRPC routers and procedures — covers naming conventions, input validation with Zod, error handling, pagination, and API structure. Also includes REST conventions as reference for a future public API layer."
---

# API Design

This project uses tRPC for type-safe, end-to-end communication between NestJS and React. There are no URLs to design or HTTP methods to choose — tRPC procedures are TypeScript functions with Zod-validated inputs.

## When to Use

- Designing new tRPC routers or procedures
- Structuring input/output schemas with Zod
- Implementing error handling or pagination
- Deciding how to organize API surface by module

## tRPC Router Structure

Organize routers by module, matching the backend's modular monolith:

```
appRouter
├── clients
│   ├── list          (query)
│   ├── getById       (query)
│   ├── search        (query)
│   ├── create        (mutation)
│   ├── update        (mutation)
│   └── getHistory    (query)
├── memberships
│   ├── plans.list    (query)
│   ├── assign        (mutation)
│   ├── renew         (mutation)
│   ├── freeze        (mutation)
│   └── getExpiring   (query)
├── payments
│   ├── register      (mutation)
│   ├── void          (mutation)
│   ├── cashRegister.open    (mutation)
│   ├── cashRegister.close   (mutation)
│   └── cashRegister.summary (query)
└── ...
```

## Naming Conventions

| Element | Convention | Examples |
|---------|-----------|----------|
| Router name | Module name, singular or plural matching the domain | `clients`, `memberships`, `payments` |
| Query procedure | Verb describing the read operation | `list`, `getById`, `search`, `getExpiring`, `getSummary` |
| Mutation procedure | Verb describing the write action | `create`, `update`, `assign`, `renew`, `freeze`, `void` |
| Nested router | Dot notation for sub-domains | `cashRegister.open`, `plans.list` |

- Use camelCase for procedure names.
- Queries read data. Mutations change data. Never mix them.
- If a procedure name reads naturally as "do X to Y," it's well-named.

## Input Validation with Zod

Every procedure has a Zod schema defining its expected input. This is the validation boundary.

```typescript
// Specific, descriptive schemas
const listClientsInput = z.object({
  search: z.string().optional(),
  page: z.number().int().positive().optional().default(1),
  limit: z.number().int().min(1).max(100).optional().default(20),
});

const createClientInput = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  documentType: z.enum(['DNI', 'CE', 'PASSPORT']),
  documentNumber: z.string().min(6).max(20),
  phone: z.string().regex(/^\+?[0-9]{7,15}$/).optional(),
  email: z.string().email().optional(),
  birthDate: z.string().date().optional(),
});
```

**Principles:**
- Be as strict as possible. If a field has a known set of values, use `z.enum()`.
- Use `.optional()` with `.default()` for pagination and filter defaults.
- Share schemas between backend validation and frontend forms where types match.
- The schema IS the documentation — name fields clearly, add constraints that reflect business rules.

## Error Handling

tRPC has its own error system. Use `TRPCError` with appropriate codes:

| tRPC Code | When to Use | Equivalent HTTP |
|-----------|-------------|----------------|
| `BAD_REQUEST` | Invalid input that passed Zod (business rule violation) | 400 |
| `UNAUTHORIZED` | Missing or invalid authentication | 401 |
| `FORBIDDEN` | Authenticated but insufficient role/permissions | 403 |
| `NOT_FOUND` | Resource doesn't exist for this tenant | 404 |
| `CONFLICT` | Duplicate or state conflict (e.g., membership already active) | 409 |
| `INTERNAL_SERVER_ERROR` | Unexpected failure | 500 |

```typescript
throw new TRPCError({
  code: 'FORBIDDEN',
  message: 'Only owner or admin can apply discounts',
});
```

- Always include a human-readable `message`.
- Never expose stack traces or internal details in errors.
- For validation errors caught by business logic (not Zod), use `BAD_REQUEST` with a clear message.

## Pagination

Use cursor-based pagination for all list procedures. Offset pagination breaks when rows are inserted during traversal.

```typescript
const paginatedInput = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(100).default(20),
});

const paginatedOutput = z.object({
  items: z.array(itemSchema),
  nextCursor: z.string().uuid().nullable(),
  totalCount: z.number().int(),
});
```

- Always include `totalCount` for the frontend to show page info.
- `nextCursor` is `null` when there are no more results.
- Use the last item's `id` as the cursor value.

## Procedure Design Principles

| Principle | In practice |
|-----------|-------------|
| One procedure, one job | Don't make a "do everything" procedure with mode flags |
| Input in, output out | No side-channel communication. Everything goes through the procedure signature |
| Idempotent queries | Calling the same query twice returns the same result (no side effects) |
| Explicit mutations | Mutations clearly state what they change. The name says the action |
| Context for auth | `tenantId`, `userId`, `role` come from the tRPC context (JWT), never from input |

## Common Mistakes

| Mistake | Fix |
|---------|-----|
| Passing `tenantId` as input | Extract from JWT context — never trust the client to send it |
| Giant "upsert" procedures | Separate create and update — they have different validation rules |
| Returning the entire Prisma model | Define explicit output schemas — control what the client sees |
| No pagination on list procedures | Always paginate. Unbounded lists break at scale |
| Swallowing errors silently | Throw `TRPCError` with the right code — the frontend needs it to show proper feedback |

---

## Reference: REST Conventions (for future public API)

The project architecture notes: "Si se necesita API pública en el futuro, se agrega una capa REST específica." These conventions apply only if/when that layer is added.

| Pattern | Convention |
|---------|-----------|
| URLs | Plural nouns (`/api/v1/clients`), no verbs |
| Methods | GET (read), POST (create), PATCH (update), DELETE (remove) |
| Status codes | 200/201/204 for success, 400/401/403/404/409/429/500 for errors |
| Versioning | URL path (`/v1/`) — bump only for breaking changes |
| Pagination | Cursor-based with `Link` headers |
| Error format | `{ "error": { "code": "...", "message": "...", "details": [...] } }` |
