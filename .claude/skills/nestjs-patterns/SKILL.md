---
name: nestjs-patterns
description: "Use when building or reviewing NestJS backend code — covers modules, providers, guards, interceptors, Prisma integration, tRPC procedures, multi-tenancy with RLS, and testing patterns for this project's modular monolith."
---

# NestJS Patterns

NestJS patterns for a modular monolith with Prisma, tRPC, and PostgreSQL RLS multi-tenancy.

## When to Use

- Building or reviewing backend modules, services, or procedures
- Setting up guards, interceptors, or middleware
- Integrating tRPC routers within NestJS modules
- Implementing multi-tenancy logic (RLS, tenant guards)
- Writing backend tests

## Core Architecture: Modular Monolith

Each module encapsulates its domain and communicates through exported service interfaces.

```
src/
  main.ts                    # Bootstrap, global pipes/guards
  app.module.ts              # Root module
  prisma/
    prisma.module.ts         # PrismaService, Prisma Client Extension (RLS)
    prisma.service.ts
  common/
    guards/                  # AuthGuard, TenantGuard, RoleGuard
    interceptors/            # Logging, audit
    decorators/              # @CurrentUser, @TenantId, @Roles
  trpc/
    trpc.module.ts           # tRPC adapter setup
    trpc.router.ts           # Root router merging all module routers
  clients/
    clients.module.ts
    clients.service.ts
    clients.router.ts        # tRPC router for this module
    dto/                     # Zod schemas for input validation
  memberships/
    ...same structure
  payments/
    ...same structure
```

## Modules, Providers, and DI

```typescript
@Module({
  imports: [PrismaModule],
  providers: [ClientsService, ClientsRouter],
  exports: [ClientsService],
})
export class ClientsModule {}

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string) {
    return this.prisma.client.findMany({
      where: { tenantId },
    });
  }

  async create(tenantId: string, data: CreateClientInput) {
    return this.prisma.client.create({
      data: { ...data, tenantId },
    });
  }
}
```

- Every injectable goes in a module's `providers` array.
- Cross-module dependencies go through `exports` and `imports` — never reach into another module's internals.
- Use `forwardRef()` only as a last resort for circular dependencies — restructure modules first.

## tRPC Integration

tRPC replaces traditional REST controllers. Each module defines its own router with Zod-validated procedures.

```typescript
// clients/dto/create-client.schema.ts
export const createClientSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  documentType: z.enum(['DNI', 'CE', 'PASSPORT']),
  documentNumber: z.string().min(6),
  phone: z.string().optional(),
  email: z.string().email().optional(),
});

export type CreateClientInput = z.infer<typeof createClientSchema>;

// clients/clients.router.ts
@Injectable()
export class ClientsRouter {
  constructor(private readonly clientsService: ClientsService) {}

  get router() {
    return t.router({
      list: t.procedure
        .input(listClientsSchema)
        .query(({ input, ctx }) =>
          this.clientsService.findAll(ctx.tenantId, input)
        ),
      create: t.procedure
        .input(createClientSchema)
        .mutation(({ input, ctx }) =>
          this.clientsService.create(ctx.tenantId, input)
        ),
    });
  }
}
```

- Input validation happens in Zod schemas at the tRPC procedure level — this is the boundary.
- The tRPC context carries `userId`, `tenantId`, and `role` from the JWT.
- Each module's router is merged into the root router in `trpc.router.ts`.

## Multi-Tenancy (RLS)

Every request is scoped to a tenant. The pattern has three layers:

**1. JWT carries tenantId:**
```typescript
// JWT payload: { sub: userId, tenantId, role }
```

**2. Guard extracts and validates:**
```typescript
@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const tenantId = request.user?.tenantId;
    if (!tenantId) throw new UnauthorizedException('Missing tenant');
    return true;
  }
}
```

**3. Prisma Client Extension sets RLS context:**
```typescript
// On every request, before any query:
await prisma.$executeRawUnsafe(
  `SET app.current_tenant = '${tenantId}'`
);
```

PostgreSQL RLS policies then filter automatically:
```sql
CREATE POLICY tenant_isolation ON clients
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

This means: even if code forgets a `WHERE tenant_id = ?`, the database enforces isolation.

## Guards and Role-Based Access

```typescript
@Injectable()
export class RoleGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.get<string[]>('roles', context.getHandler());
    if (!requiredRoles) return true;
    const { role } = context.switchToHttp().getRequest().user;
    return requiredRoles.includes(role);
  }
}

// Usage with decorator:
@Roles('owner', 'admin')
```

Fixed roles in this project: `owner`, `admin`, `receptionist`. Permissions per role are defined in `docs/definicion-producto.md`.

## Interceptors

```typescript
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { userId, tenantId } = request.user;
    // Log: who did what, when, for which tenant
    return next.handle().pipe(
      tap(() => {
        // Record audit entry after successful operation
      }),
    );
  }
}
```

The audit log is transversal — Prisma middleware can also handle this for all write operations.

## Testing

```typescript
describe('ClientsService', () => {
  let service: ClientsService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        ClientsService,
        {
          provide: PrismaService,
          useValue: {
            client: {
              findMany: jest.fn(),
              create: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get(ClientsService);
    prisma = module.get(PrismaService);
  });

  it('creates a client for the given tenant', async () => {
    const mockClient = { id: '1', firstName: 'Juan', tenantId: 'tenant-1' };
    jest.spyOn(prisma.client, 'create').mockResolvedValue(mockClient);

    const result = await service.create('tenant-1', createInput);
    expect(result.tenantId).toBe('tenant-1');
  });
});
```

For integration tests, use a real PostgreSQL database to verify RLS policies work.

## Common Pitfalls

| Pitfall | Fix |
|---------|-----|
| Circular module dependencies | Restructure — extract shared logic into a separate module |
| Business logic in routers/controllers | Move to services — routers only handle input/output |
| Forgetting RLS setup on a request | Prisma Client Extension handles it globally — verify it's applied |
| Not exporting shared services | Add to `exports` in the module for cross-module use |
| Hardcoding tenant checks in queries | Rely on RLS — explicit `WHERE tenant_id` is defense-in-depth, not the primary mechanism |
| Mocking Prisma with wrong shape | Match the actual Prisma Client API — use `jest.fn()` on the model methods |
