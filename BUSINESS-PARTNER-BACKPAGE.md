# Patriot Peptides USA — Business Partner Back Page

Handoff doc for Claude. Everything below is what's live on the `business-partners-orders` branch of `patriotpepps-ai/PatriotPeptides` as of December 21, 2026.

---

## What it is

A partner portal where approved wholesale business partners log in, see their tiered price sheet, place group orders, track shipments, and message the owner. Separate from the regular shopper account system.

## Public-facing pages

### `login.html` — shopper sign-in (NOT the partner login)
- Email + one-time code flow, or password fallback
- Uses `js/pst-account.js` (v533) and `js/pst-core.js` (v574)
- Supabase auth via CDN `@supabase/supabase-js@2.45.4`
- Theme toggle (light/dark) applied before paint via inline script reading `localStorage.ppu-theme`

### `wholesale-apply.html` — public application form
- Title: "Apply for a wholesale account"
- Driven by `js/ppu-wholesale-apply.js` (v1)
- Copy explains tiers:
  - **Runner**: 5+ kits/month
  - **Vendor**: $1,000+/month — best pricing
- Perks listed: tiered pricing on 10-vial kits, group orders twice a month, third-party lab reports every lot
- Review promise: hand-reviewed, ~2 business days; approved partners get a partner page with their price sheet
- Renders into `[data-wsa]` container

### `vendor.html` — THE partner back page
- Body tag: `data-page="vendor"`
- Scripts: `ppu-referral.js` (v1), `pst-core.js` (v573), `ppu-tracks.js` (v2), `ppu-partner.js` (v16)
- A staging copy exists at `staging/vendor.html` running older versions (pst-core v572, ppu-partner v12) — do not confuse the two

## Partner-side JavaScript

### `js/ppu-partner.js` (32 KB, v16)
The core partner portal logic. Includes 17Track shipment tracking (`via: "17track"`, `track17` function). Handles the partner dashboard experience on vendor.html.

### `js/ppu-wholesale.js` (1.8 KB)
Lightweight wholesale helpers.

### `js/ppu-wholesale-apply.js` (5 KB, v1)
Application form submission logic for wholesale-apply.html.

## Owner-side (admin) JavaScript

### `js/ppu-owner-partners.js` (30 KB)
Approve/Decline wholesale applications. Lives inside `admin.html`.

### `js/ppu-owner-partnercode.js` (8 KB)
Partner code management — generating and assigning partner codes.

### Related owner modules
- `ppu-owner-group.js` (61 KB) — group order management
- `ppu-owner-kit.js` — kit-level partner tools
- `ppu-owner-labels.js` (28 KB) — label designer for partner shipments
- `ppu-owner-lots.js` (20 KB) — lot tracking
- `ppu-owner-merch.js` (25 KB) — merch for partners
- `ppu-owner-messages.js` — partner messaging
- `ppu-owner-reviews.js` — review moderation
- `ppu-owner-tests.js` (19 KB) — test suite
- `ppu-owner-due.js` — payment due tracking
- `ppu-owner-chat.js` — owner chat

## Backend

### `server/functions/`
Netlify-style serverless functions. Includes `ppu-group-mail` (group order emails, 17Track links).

### `server/sql/`
SQL migrations, including:
- `add-incoming-po-number-and-mass-receive.sql` (7 KB)
- `add-selective-po-receiving.sql` (5 KB)

## Key commit

`425d167` — Dec 18, 2026: "Wholesale applications: apply page for businesses, Approve/Decline in owner Partners"

## Branch status

- `business-partners-orders` currently points at the same commit as `main` (SHA 4316809)
- A separate branch `backup-before-logo-cleanup` was created Dec 21
- Latest main push: Dec 20 — split-shipment tracking for group orders
- **Open question**: whether partner-portal work is truly merged to main or the branch name is stale relative to content

## What Claude should do

1. Read `vendor.html` + `js/ppu-partner.js` end to end to map the partner login/session flow
2. Map how `ppu-owner-partners.js` in `admin.html` connects approve/decline to the partner record
3. Identify any gaps between the apply form fields and what the owner review screen shows
4. Check whether partner login reuses shopper auth (`login.html` / `pst-account.js`) or has its own session path
5. Diff `staging/vendor.html` vs `vendor.html` to isolate what v16 of ppu-partner.js changed

## URLs

- Live site: https://www.patriotpeptides-usa.com
- Apply page: https://www.patriotpeptides-usa.com/wholesale-apply.html
- Partner page: https://www.patriotpeptides-usa.com/vendor.html
- Repo: https://github.com/patriotpepps-ai/PatriotPeptides
