# Landing Page Scripted Live Demo Animations

The Skulify landing page ([`frontend/src/pages/LandingPage.tsx`](../frontend/src/pages/LandingPage.tsx)) features a two-layer **scripted live UI diorama system** under `frontend/src/components/landing/peeks/` that demonstrates real school workflows without requiring visitors to sign in.

> **Scope Note:** The landing page demos intentionally focus on school-facing roles (Admin, Teacher, Parent, Pupil) and **exclude** any Super Admin live theme/logo customizer.

---

## 1. Core Primitives

* **Viewport, Reduced-Motion & Telemetry Gate ([`PeekFrame.tsx`](../frontend/src/components/landing/peeks/PeekFrame.tsx)):**
  * Uses `IntersectionObserver` (`threshold: [0, 0.25, 0.5]`) so each demo only plays while at least 25% visible in the viewport and resets cleanly when scrolled off-screen.
  * Detects `prefers-reduced-motion: reduce` and swaps animated scenes for curated `staticAlt` completed-state snapshots.
  * Dispatches `landing:peek_cycle` `CustomEvent` (`{ peekId, cycle, timestamp }`) on every completed loop for engagement analytics.
  * Wraps every scene in `pointer-events-none select-none` with `role="img"` and descriptive `aria-label`.
* **Declarative Timeline Loop ([`usePeekTimeline.ts`](../frontend/src/components/landing/peeks/usePeekTimeline.ts)):**
  * Accepts `{ initialState, keyframes: { at: ms, state: Partial<S> }[], loopMs, active, onCycleComplete }` to drive simulated clicks, typing, status transitions, and loading states deterministically.
* **Shared Window Chrome & Theme-Aware Pointer Cursor ([`_shared/index.tsx`](../frontend/src/components/landing/peeks/_shared/index.tsx)):**
  * `PeekChrome`, `PeekCard`, and `Chip` provide consistent macOS-style window framing and semantic HSL status pills.
  * `FingerCursor` renders a **theme-aware SVG pointer icon cursor** filled with `hsl(var(--primary))`, outlined with `hsl(var(--card))`, and paired with a subtle primary click ripple that adapts automatically to Light/Dark modes and tenant brand colors.

---

## 2. Two Layers of Live Demos

### Layer 1 — Interactive Feature Reels Carousel ([`FeatureCarouselSection.tsx`](../frontend/src/components/landing/peeks/FeatureCarouselSection.tsx))
* Auto-advances every **`6000 ms`** (pauses on hover, focus, and `prefers-reduced-motion`; supports touch swipe, prev/next arrows, and pill dot indicators).
* Showcases 6 compact `Mini*Peek` scenes ([`mini/MiniPeeks.tsx`](../frontend/src/components/landing/peeks/mini/MiniPeeks.tsx)):
  1. *90-Second Daily Roll Call*
  2. *Unified CA & Exam Grading*
  3. *Resilient Paystack Webhooks*
  4. *1-Week Auto Exam Scheduling*
  5. *A4 Print-Ready Report Cards*
  6. *Tenant-Scoped Dynamic RBAC*

### Layer 2 — 5 Scripted Core Skulify Dioramas ([`CoreDioramas.tsx`](../frontend/src/components/landing/peeks/CoreDioramas.tsx) + [`scripts/index.ts`](../frontend/src/components/landing/peeks/scripts/index.ts))
Tabbed `CorePortalShowcase` in the `#previews` (*Live Portals*) section:
1. **Admin Admissions:** Exam verification → one-click approval → temporary credentials emailed.
2. **Teacher Roll Call:** Individual pupil status taps → register lock.
3. **CA & Exam Grid:** Live score entry with `UNIFIED_GRADING_SCALE` grade recalculation → publish.
4. **Parent Paystack:** Term tuition invoice → checkout modal → HMAC-SHA512 webhook verification → receipt unlocked.
5. **Pupil Report Card:** Progressive subject reveal → A4 print-ready sign-off.

---

## 3. Ambient Motion & Navigation Polish

* **Hero Highlight SVG Underline Draw (`animate-underline-draw`):** Draws an emerald stroke beneath `tenant.heroHighlight` on load (static when reduced-motion is enabled).
* **Eyebrow Pulse Glow (`animate-pulse-glow`):** Subtle primary ring pulse on section badges.
* **Floating `GroupNavRail` (`hidden 2xl:flex`) + Divider Flare (`animate-group-divider-flare`):** Clicking any rail anchor briefly flares the target section's top border.
