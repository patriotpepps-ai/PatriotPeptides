# Shipping (Dec 29 2026)

- **Labels** are bought in Pirate Ship, which has no connection for custom sites. Owner app → order → **Ship with Pirate Ship** copies the
  address, opens Pirate Ship, and takes the tracking number back (`js/ppu-owner-ship.js`, `shipFlow` in `js/pst-owner-ops.js`).
- **Delivered** happens by itself: `server/functions/ppu-track-delivery` runs every 3 hours (`server/sql/99ba_track_delivery.sql`), reads
  tracking through Shippo (`SHIPPO_API_KEY`), marks the order delivered and sends the Delivered email once. Hand deliveries are tapped by hand.
- `ppu_ship_settings` holds the box sizes and the address printed on purchase orders. `ppu_shipping_labels` and the `ship-label` function
  are from the old Shippo label screen and are no longer used by the site.
