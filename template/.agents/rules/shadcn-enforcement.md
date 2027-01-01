---
trigger: always_on
---

# ShadCN UI Enforcement & Discipline

All UI in `apps/web/src/routes/` and `apps/web/src/components/` must be built with ShadCN UI components and semantic tokens, installed on demand and composed according to this workspace's `base-lyra` configuration (`apps/web/components.json`).

## 1. Canonical ShadCN CLI v4 Workflow (On-Demand Only)

- Always follow **`search` -> `docs` -> `add -y`** using the `shadcn` CLI with `--cwd apps/web` (`bunx shadcn@latest ... --cwd apps/web`, or `pnpm dlx` / `npx` matching `__PACKAGE_MANAGER__`), or the `shadcn` MCP server and skill before writing UI code.
- **On-demand installation only**: install a component only when a feature actively renders it. Never pre-install or scaffold unused components in `apps/web/src/components/ui/`.
- **Starter primitives vs. feature wrappers**: `apps/web/src/components/ui/` contains official ShadCN registry primitives (including `drawer` and `switch`) plus starter-provided custom primitives (such as `currency-input`, `money`, `user-avatar`, `states`, `row-actions`, `segmented-control`, `radio-card-group`, `responsive-data-list`, `password-input`, `search-input`, and `attachment`). You may customize existing files in `apps/web/src/components/ui/`, and you must install new registry primitives via `shadcn add`. Place new feature or domain wrappers in `apps/web/src/components/`, never as manually created files in `apps/web/src/components/ui/`.
- Do not hand-roll primitives (buttons, dialogs, tabs, cards, inputs, selects, tooltips, tables, skeletons, separators, badges, avatars, or progress bars) when an equivalent exists in the ShadCN registry or `apps/web/src/components/ui/`.

## 2. `base-lyra` / `@base-ui/react` Discipline

- This project uses style **`base-lyra`** backed by **`@base-ui/react`** rather than Radix UI.
- Use Base UI's **`render` prop** for polymorphic composition. Never use Radix's `asChild` prop.
- Respect **`rtl: false`** as configured in `apps/web/components.json`.
- Use **`lucide-react`** icons (`iconLibrary: "lucide"`).
- **Forms & detail panels use responsive Base UI `Drawer` (no Vaul)**: Use `FormDrawer` (`@/components/form-drawer`) built on official shadcn/ui Base UI `Drawer` (`@base-ui/react/drawer`, `apps/web/src/components/ui/drawer.tsx`). On desktop and tablet viewports (`>= 768px`, `useIsMobile() === false`), open from the right (`swipeDirection="right"`, `showSwipeHandle={false}`). On mobile viewports (`< 768px`, `useIsMobile() === true`), open from the bottom with a swipe handle (`swipeDirection="down"`, `showSwipeHandle={true}`). Omit the top-right `X` close button when `footer` (`Batal`/`Simpan`) is provided (unless `showCloseButton` is explicitly overridden). For multi-step forms, use `NestedFormDrawer` (nested `<Drawer>`) opening from the same direction so the parent drawer stays mounted and stacked behind the frontmost drawer. Reserve `Dialog` (`ConfirmDeleteDialog`, `BlockedDeleteDialog`) for alert/confirmation dialogs (`role="alertdialog"`).
- **Phone inputs use `PhoneInput` (`InputGroup` dial-code-only prefix)**: Keep the closed trigger showing dial code only (`+62`), preserve ISO country codes inside dropdown options (`Indonesia (ID) +62`), use `border-destructive` / `ring-destructive/25` for invalid borders, keep mobile trigger sizing at least `h-10 md:h-9`, and localize combobox labels via `appLocale`.
- **Binary data toggles use official Base UI `Switch`**: Use `Switch` (`@/components/ui/switch`, built on `@base-ui/react/switch` from `base-lyra`, `apps/web/src/components/ui/switch.tsx`) for binary on/off data toggles such as active/inactive status in forms, tables, and settings. Compose labeled form rows with `Field` (`orientation="horizontal"` or `orientation="responsive"`), `FieldContent`, `FieldLabel`, and `FieldDescription`. Style invalid checked tracks with destructive tokens (`aria-invalid:data-checked:bg-destructive dark:aria-invalid:data-checked:border-destructive dark:aria-invalid:data-checked:bg-destructive`). Keep Base UI's default transitions instead of replacing the thumb with custom motion wrappers, and do not hand-roll toggle controls or substitute a checkbox for on/off data toggles.

## 3. Core vs. Shell Rule (External Libraries)

- For specialized third-party libraries (such as Apache ECharts in `apps/web/src/components/charts/echarts-canvas.tsx`, maps, rich-text editors, or canvas widgets):
  - **Core**: the library's own mount node (for example, `<div ref={chartRef} />` in `apps/web/src/components/charts/echarts-canvas.tsx`) is allowed.
  - **Shell**: all surrounding chrome — cards, headers, tabs, filter buttons, dropdowns, badges, tooltips, loading skeletons, and empty states — **must** use ShadCN components.

## 4. Annotated Escape Hatch (`@shadcn-exempt`)

- Allowed **only in Zone 2** (`apps/web/src/routes/` and `apps/web/src/components/`, excluding `apps/web/src/components/ui/`) when no ShadCN component or external-library core fits. Never use `@shadcn-exempt` in `apps/web/src/components/ui/`.
- **Next-line only**: place `// @shadcn-exempt: <specific technical reason>` (or `{/* @shadcn-exempt: <specific technical reason> */}`) on the immediately preceding line directly above the opening JSX tag, with no blank line between them.
- **Minimum 10 characters**: provide a concrete technical constraint of at least 10 characters (for example, `virtualized scroll viewport required by react-virtual`).
- **No cliché excuses**: vague reasons such as `styling`, `simpler`, `faster`, `custom layout`, `avoid installing`, or `easier` are rejected.
- **Max 3 exemptions per file**.
- **Never bypass Zona 1**: `@shadcn-exempt` cannot suppress Zona 1 rules (`<button>`, `<input>`, `<select>`, `<textarea>`, `<table>`, `<dialog>`, `asChild`, `animate-pulse`, or interactive `<div`/`<span` with `onClick` or `role`).

## 5. Zone 3 Audit & Mandatory User Transparency

- Whenever **any** `@shadcn-exempt` annotation is added or modified, you **must**:
  1. **Spawn a read-only reviewer check** before finishing: verify each exemption against the ShadCN registry list and `package.json`, defaulting to **reject** unless no registry component or composition satisfies the requirement.
  2. **List every `@shadcn-exempt`** in your final summary to the user with its **file path, line number, and reason**.
- Before completing UI work, run `__PACKAGE_MANAGER__ run lint` and `__PACKAGE_MANAGER__ run lint:ui` (when available) to verify zero guardrail violations.
