---
name: react-patterns
description: "Use when writing, reviewing, or refactoring React components in this project — covers component design, hooks, state management, data fetching with tRPC, performance optimization, forms, and accessibility. Applies to React + Vite SPA with shadcn/ui, TanStack Router/Table, Recharts, and React Hook Form + Zod."
---

# React Patterns

Patterns for building the React + Vite SPA frontend. This project does not use Next.js, SSR, or Server Components — everything runs client-side.

## When to Use

- Writing or reviewing React components
- Choosing state management strategies
- Implementing data fetching with tRPC
- Optimizing performance (re-renders, bundle size)
- Building forms, tables, or dashboards

## Functional Components

- Always use function components. No class components for new code (exception: error boundaries, the one valid use of classes).
- Keep components small — one responsibility per component.
- Extract reusable logic into custom hooks.

## Hooks Patterns

| Hook | When to Use | Key Rule |
|------|-------------|----------|
| `useState` | Simple local state | Use updater functions (`setX(prev => ...)`) when new state depends on previous |
| `useReducer` | Complex state with multiple sub-values or transitions | Prefer over multiple `useState` when state changes are related |
| `useEffect` | Side effects (subscriptions, timers, DOM manipulation) | Always specify dependencies. Always clean up in the return function |
| `useCallback` | Stabilize callbacks passed to memoized children | Don't wrap every function — only when identity matters for performance |
| `useMemo` | Cache expensive computations | Profile before adding. Premature memoization adds complexity for no gain |
| `useRef` | DOM access or mutable values across renders | Never triggers re-render — use for values that change but shouldn't re-render |
| Custom hooks | Encapsulate reusable stateful logic | Prefix with `use`. Return tuples or objects. Examples: `useDebounce`, `useLocalStorage` |

**Anti-pattern:** Never define a component inside another component. It recreates the inner component on every render, destroying state.

## State Management

| Scope | Tool | Example |
|-------|------|---------|
| Component-local | `useState`, `useReducer` | Form input, toggle, counter |
| Subtree / theme / auth | React Context + `useContext` | Current user, tenant, theme |
| Server state | `@trpc/react-query` (TanStack Query) | API data, cache, mutations |

- Avoid prop drilling beyond two levels — lift state or use context.
- Keep context providers narrow to limit re-renders. Split auth context from theme context.
- **Server state is not client state.** Don't duplicate tRPC query results into local state. Use the cache.

## Data Fetching with tRPC

tRPC with React Query is the data fetching layer. No raw `fetch`, no `useEffect` + loading state.

| Pattern | When |
|---------|------|
| `trpc.module.procedure.useQuery()` | Read data on mount or on dependency change |
| `trpc.module.procedure.useMutation()` | Write operations (create, update, delete) |
| `utils.module.procedure.invalidate()` | Refetch after a mutation changes related data |
| Optimistic updates | When immediate UI feedback matters (toggling, counters) |

- Let React Query manage loading, error, and cache states — don't reinvent them.
- Use `enabled` option to conditionally fetch (e.g., only fetch when a filter is selected).
- Prefetch data for likely navigation targets to eliminate perceived load times.

## Component Composition

- Prefer composition over configuration props. Use `children`, render props, or compound components.
- For complex UI, use compound components:

```
<DataTable columns={columns} data={data}>
  <DataTable.Toolbar />
  <DataTable.Content />
  <DataTable.Pagination />
</DataTable>
```

- Avoid deep component hierarchies. If a component has more than 3 levels of nesting, flatten.

## Performance Optimization

Optimizations that matter for a React + Vite SPA:

### Re-render Prevention

| Technique | When |
|-----------|------|
| Functional `setState` | Stable callback references without useCallback |
| Derive state during render | Instead of syncing with useEffect — if you can compute it from props/state, do it inline |
| Split context | Separate frequently-changing values from stable ones |
| `React.memo` | Only when profiling confirms unnecessary re-renders on a child |

### Bundle Size

| Technique | Impact |
|-----------|--------|
| `React.lazy()` + `Suspense` | Code-split heavy routes or modals (e.g., reports, charts) |
| Direct imports from module paths | Import `import { Button } from '@/components/ui/button'`, not from barrel `index.ts` |
| Dynamic imports for heavy libs | Load Recharts, ExcelJS, PDFKit only when the user navigates to that feature |
| Tree-shake unused components | Vite handles this — but barrel files defeat it |

### General

- Debounce search inputs and filter changes (300ms is a good default).
- Virtualize long lists with TanStack Table's virtualization or `react-virtual`.
- Use `content-visibility: auto` in CSS for off-screen sections.

## Form Handling

This project uses React Hook Form + Zod. These are the patterns:

- Define Zod schemas and infer TypeScript types from them. Share schemas between client validation and tRPC input validation when possible.
- Use `useForm` with `zodResolver`.
- Show inline field errors next to the input, not in a summary.
- Disable submit during pending state.
- For multi-step forms, use form state to track the current step — not URL routing.

## Error Boundaries

- Wrap route segments in error boundaries for graceful degradation.
- Use `react-error-boundary` with a fallback UI and retry mechanism.
- Log errors to the console (and in production, to an error tracking service).
- Never let an error in one section crash the entire app.

## Accessibility

- Use semantic HTML (`button`, `nav`, `main`, `dialog`, `table`) before ARIA.
- shadcn/ui and Radix provide accessible primitives — use them as intended.
- Manage focus: trap in modals, restore on close, auto-focus first input in forms.
- All interactive elements are keyboard-accessible.
- Provide `aria-label` for icon-only buttons.
- Test with keyboard navigation. If you can't tab to it, it's broken.

## Project Libraries Quick Reference

| Library | Purpose | Key Pattern |
|---------|---------|-------------|
| shadcn/ui + Radix | UI components | Customizable, accessible primitives |
| TanStack Table | Data tables | Headless — you control the rendering |
| TanStack Router | Client-side routing | Type-safe, file-based conventions |
| Recharts | Charts (dashboard) | Declarative, composable chart components |
| React Hook Form + Zod | Form management | Schema-first validation, minimal re-renders |
| @trpc/react-query | Data fetching | Type-safe queries/mutations with caching |
