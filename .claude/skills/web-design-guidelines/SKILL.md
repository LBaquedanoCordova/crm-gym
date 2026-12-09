---
name: web-design-guidelines
description: "Use when reviewing UI code, checking accessibility, auditing design consistency, building responsive layouts, or working with shadcn/ui and Radix components. Applies to: accessibility reviews, UI audits, responsive design, component styling, layout decisions."
---

# Web Design Guidelines

Guidelines for building accessible, consistent, and responsive UI in this project's React + Vite SPA with shadcn/ui + Radix.

## When to Use

- Reviewing or writing UI components for accessibility
- Auditing design consistency across screens
- Building responsive layouts
- Choosing between shadcn/ui components
- Styling decisions (spacing, typography, color)

## Accessibility Checklist

Every UI component and page should pass these checks:

### Keyboard Navigation

| Check | Requirement |
|-------|-------------|
| Tab order | All interactive elements reachable via Tab in logical order |
| Focus visible | Focus ring is clearly visible on every interactive element |
| Modal focus trap | Focus stays inside open modals/dialogs, restores on close |
| Escape closes | Modals, dropdowns, and popovers close on Escape |
| Enter/Space activates | Buttons and links respond to keyboard activation |

### Semantic HTML

| Element | Use for |
|---------|---------|
| `<button>` | Actions (submit, toggle, open) — never a `<div>` with onClick |
| `<a>` | Navigation to another page or section |
| `<nav>` | Main navigation, sidebar navigation |
| `<main>` | Primary page content (one per page) |
| `<table>` | Tabular data (clients list, payment records) — never for layout |
| `<dialog>` | Modals (Radix Dialog handles this) |
| `<form>` | Any group of inputs that submit together |
| `<label>` | Every form input needs an associated label |

### ARIA

- Use ARIA only when semantic HTML isn't enough. Radix and shadcn/ui handle most ARIA automatically.
- Icon-only buttons need `aria-label`: `<Button aria-label="Buscar cliente"><SearchIcon /></Button>`
- Loading states: `aria-busy="true"` on the container being loaded.
- Dynamic content: `aria-live="polite"` for status messages (toast notifications, form success).
- Tables with complex headers: use `aria-describedby` or `aria-labelledby`.

### Color and Contrast

| Check | Minimum |
|-------|---------|
| Text contrast (normal) | 4.5:1 against background (WCAG AA) |
| Text contrast (large, 18px+) | 3:1 against background |
| Non-text elements (icons, borders) | 3:1 against background |
| Color not sole indicator | Don't convey meaning by color alone — add icons, text, or patterns |

shadcn/ui's default themes meet contrast requirements. If customizing colors, verify contrast ratios.

## Responsive Design

This is a CRM used at a gym reception desk — primarily desktop, but should work on tablets.

### Breakpoints

| Breakpoint | Target | Priority |
|------------|--------|----------|
| ≥1024px | Desktop (primary use) | High — optimize for this |
| 768px–1023px | Tablet | Medium — should be usable |
| <768px | Mobile | Low — basic functionality, not optimized |

### Layout Patterns

| Pattern | Use for |
|---------|---------|
| Sidebar + content | Main app layout (navigation sidebar, content area) |
| Data table with horizontal scroll | Client lists, payment records on smaller screens |
| Stacked cards | Dashboard KPIs, summary sections |
| Responsive grid | Settings, configuration panels |

- Use CSS Grid for page-level layout, Flexbox for component-level alignment.
- Tables scroll horizontally on small screens — don't stack table rows into cards (data density matters for CRM).
- Dashboard adapts: 3-4 columns on desktop → 2 on tablet → 1 on mobile.

## shadcn/ui and Radix Patterns

### Component Selection

| Need | shadcn/ui Component |
|------|-------------------|
| Actions | `Button`, `DropdownMenu` |
| Data entry | `Input`, `Select`, `Checkbox`, `RadioGroup`, `DatePicker` |
| Data display | `Table`, `Card`, `Badge`, `Avatar` |
| Feedback | `Toast`, `Alert`, `Dialog` (confirmation), `Skeleton` (loading) |
| Navigation | `Tabs`, `Breadcrumb`, `NavigationMenu` |
| Layout | `Sheet` (mobile sidebar), `Separator`, `ScrollArea` |

### Styling Conventions

- Use CSS variables from the shadcn/ui theme for all colors — never hardcode hex values.
- Spacing follows a 4px grid: `p-1` (4px), `p-2` (8px), `p-4` (16px), `p-6` (24px).
- Typography uses the theme's font scale — don't set arbitrary font sizes.
- For custom styling, extend with Tailwind utilities or `cn()` utility. Don't override component internals.

### Consistent Interaction Patterns

| Interaction | Pattern |
|-------------|---------|
| Destructive action (delete, void) | Confirmation dialog before execution |
| Form submission | Disable button + show loading state during submit |
| Long lists | Pagination (cursor-based), not infinite scroll |
| Search/filter | Debounced input (300ms), clear button when active |
| Empty state | Meaningful message + action button (e.g., "No hay clientes. Registrar el primero.") |
| Error state | Inline message near the failed element, not a generic page error |
| Success feedback | Toast notification, auto-dismiss after 3-5 seconds |

## Page Structure

Every page in the CRM follows this structure:

```
Page
├── Header (page title, breadcrumb, primary action button)
├── Filters/Search bar (if applicable)
├── Content area
│   ├── Data table / Cards / Form
│   └── Pagination (if applicable)
└── (No footer — CRM app, not a website)
```

- Primary action button (e.g., "Nuevo Cliente") is always top-right.
- Search/filter bar is always above the data it filters.
- Loading states use Skeleton components matching the layout shape.

## Supplementary Reference

For additional web interface guidelines, the following external resource can be consulted:

```
https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
```

Use as supplementary material, not as the primary source — the guidelines above take precedence for this project.
