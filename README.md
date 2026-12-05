# Louis Electronics Ltd: POS & Inventory

## Run it (first time on a computer)
1. Install Node.js 20+ and PostgreSQL. Create an empty database called `louis_pos`.
2. Open `.env`: check `DATABASE_URL` (your Postgres password) and keep `SESSION_SECRET` private.
3. In this folder:
   ```
   npm install
   npm run db:push      # creates the tables (safe to re-run)
   npm run build
   npm start            # open http://localhost:3000
   ```
4. **First visit:** the screen asks you to create the **owner account**. There are no default passwords any more.
5. Sign in, go to **Backup & Settings -> Staff Accounts** and add a login for each cashier.

## Phones, tablets and laptops
The whole app adapts to the screen. On phones and tablets the menu opens from the ☰ button; on a phone the POS
shows a "View cart" bar at the bottom, and tables scroll sideways inside their card. On laptops everything stays as before.

## Your shop's name, logo, address and phone
**Backup & Settings -> Business Profile** (owner only). Upload a logo and edit the name, tagline, address, phone, email,
location, terminal name, what you sell, and the receipt thank-you message. Click **Save changes** and the login screen,
sidebar, browser tab and all printed receipts (58mm, 80mm and A4) update immediately. These details are included in backups.
The settings table is created automatically; no extra setup step is needed.

## Selling something that is not registered
On the POS screen click **Add an item that is not in the system**, type the name, the price and the quantity, then **Add to cart**.
It prints on the receipt and shows in Sales History and reports, but it is not added to your product list and has no stock.
Owners can also type the item's cost so its profit is counted; without a cost, no profit is counted on that line.

## Every day
**Backup & Settings -> Download JSON Backup.** Keep the file on a USB drive or email it to yourself.
A backup can be restored on the same screen (Upload / Restore). It replaces everything, all-or-nothing.

## Opening for real business
If your database still holds the old demo products/sales: **Backup & Settings -> Erase All Business Data**
(download a backup first; staff accounts are kept).

## Old demo accounts
If your database already had `owner/owner123`, `cashier/cashier123` or `louis/louis123`, they still work once;
the system scrambles the password on first login and asks you to choose a new one.

## Notes
- Set `COOKIE_SECURE="true"` in `.env` once the site is served over HTTPS.
- Fonts (Inter/Archivo) are downloaded when you run `npm run build`, so build with internet; running is offline.
- Cashiers cannot see cost prices, profit, reports, logs, backups or settings. This is enforced on the server, not just hidden in the UI.
