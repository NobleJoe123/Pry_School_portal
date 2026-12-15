# Mobile Responsiveness & Dark / Light Theme Architecture

---

## 1. Responsive Navigation Shell (`<1024px` vs `≥1024px`)

Implemented in [`frontend/src/components/DashboardLayout.tsx`](../frontend/src/components/DashboardLayout.tsx) and [`superadmin/src/App.tsx`](../superadmin/src/App.tsx):

* **Desktop (`≥1024px` / `lg`):**
  * Collapsible `<Sidebar>` (`w-60` expanded / `w-14` collapsed in School Portal; `w-64` / `w-16` in Super Admin) persisted in `localStorage` (`skulify_sidebar_collapsed` / `skulify_superadmin_sidebar_collapsed`).
  * Sticky glass `<Navbar>` displaying current page title, active Session/Term pill, live/offline outbox status, `<ThemeToggle>`, and notification center.
* **Mobile & Tablet (`<1024px`):**
  * Desktop sidebar hides automatically and a **44 × 44 px** touch-target floating menu button at the bottom-end corner (`end-4`) opens the slide-in navigation drawer.
  * **Accessible Mobile Drawer:** Implements **body scroll-lock**, **keyboard focus trap & trigger restore**, **Escape-to-close**, and **iOS safe-area insets** (`env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`).
  * Role-specific quick-access bottom navigation bar (`MOBILE_TABS`) with safe-area padding; `<ScrollToTopFab>` automatically clears both the bottom bar and the floating menu button.
* **Logical Spacing & Touch Ergonomics:**
  * Uses logical Tailwind utilities (`start-`, `end-`, `ms-`, `me-`, `ps-`, `pe-`, `text-start`, `border-e`) across shell components and forms.
  * Inputs maintain `16px` (`text-base sm:text-sm`) on mobile to prevent iOS Safari auto-zoom.

---

## 2. Dashboard Responsive Grids & Persisted Collapsible Bands

* **Persisted Collapsible Bands (`usePersistedSet` + `<CollapsibleBand>`):**
  * [`frontend/src/hooks/usePersistedSet.ts`](../frontend/src/hooks/usePersistedSet.ts) persists collapsed section IDs in `localStorage` so users on phones can fold bands they aren't actively using without endless scrolling.
  * Wired into `AdminDashboard.tsx` (`skulify_admin_collapsed_bands`) and `TeacherDashboard.tsx` (`skulify_teacher_collapsed_bands`).
* **Fluid Grid Breakpoints:**
  * **Admin Operations Center:** Single-column stack on mobile/tablet → **9:3 split** (`grid-cols-1 lg:grid-cols-4`, `lg:col-span-3` primary operations + `lg:col-span-1` activity & notices sidebar) on desktop.
  * **KPI Stat Tiles:** Scale fluidly (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-6` on Admin; `grid-cols-2 lg:grid-cols-4` on Teacher), hiding secondary helper subtext (`hidden sm:block`) on narrow phone viewports.
  * **Tables & Filters:** Dense tables sit inside `overflow-x-auto` containers and `<CollapsibleFilterBar>` wraps cleanly without causing page-level horizontal overflow.

---

## 3. Dark, Light & System Theme Architecture

Implemented in [`frontend/src/context/ThemeContext.tsx`](../frontend/src/context/ThemeContext.tsx), [`frontend/src/components/ui/ThemeToggle.tsx`](../frontend/src/components/ui/ThemeToggle.tsx), and [`superadmin/src/App.tsx`](../superadmin/src/App.tsx):

* **3 Runtime Modes (`light` | `dark` | `system`):**
  * Defaults to `system`, tracking `window.matchMedia('(prefers-color-scheme: dark)')` live.
  * Persisted per-app in `localStorage` (`skulify_theme` in School Portal, `skulify_superadmin_theme` in Super Admin) and **synchronized across open browser tabs** via the `window` `storage` event.
  * Applies `.light` or `.dark` on `<html>` **and** sets `document.documentElement.style.colorScheme = resolvedTheme` so native scrollbars, date pickers, and form controls match the active theme.
  * Updates `<meta name="theme-color">` dynamically for mobile browser chrome.
* **`<ThemeToggle>` UI:** Header dropdown displaying the **opposite icon** of the resolved theme (`Sun` in dark mode, `Moon` in light mode) with checkmarks for **Light**, **Dark**, and **System**.
* **Semantic HSL Token System (`frontend/src/index.css`):**
  * Zero hardcoded light/dark hex colors in layout or settings components—everything uses `--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--success`, `--warning`, `--destructive`, `--muted`, `--muted-foreground`, `--border`, `--input`, and `--ring`.
  * **WCAG AA Contrast Pass:** `--muted-foreground` is tuned to `215 22% 36%` (Light) and `215 22% 70%` (Dark), paired with clear `:focus-visible` outlines (`hsl(var(--ring) / 0.75)`).
  * **Glass vs. Solid Discipline:** `.glass` and `.auth-glass` are reserved for floating headers, drawers, and auth cards; data tables, score grids, and ledgers stay on solid `--card` surfaces for maximum legibility.
