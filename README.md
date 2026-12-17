# Hippie4U

Editorial shop for Hippie4U's hand-beaded waist beads, body chains, shell earrings and bracelets.

Customers never make an account. They add pieces to a bag, check out with a name and WhatsApp number, pay by mobile money, and upload a screenshot of the payment on a private order page. The owner checks the proof in the admin, confirms it, and a numbered receipt appears on the customer's order page.

Runs on Cloudflare Workers: static pages from this folder, a small API in `src/worker.js`, orders in D1, payment screenshots in a private R2 bucket.

## Pages

| Page | For |
| --- | --- |
| `index.html`, `shop.html`, `shoots.html` | The shop and the editorials |
| `checkout.html` | Guest checkout (name, WhatsApp number, pickup or delivery) |
| `order.html?ref=...&t=...` | The customer's private order page: how to pay, proof upload, status, receipt link |
| `receipt.html` | Printable receipt (print or save as PDF from the browser) |
| `admin.html` | Owner admin: check proofs, confirm or reject, mark collected or delivered, payment settings |

If the API is not reachable (for example the pages are opened on a plain static host), checkout falls back to sending the order on WhatsApp.

## First deploy

Needs a free Cloudflare account and Node 20+.

The repo is connected to Cloudflare Workers Builds (Worker name `hippie4uu`), so every push to `main` deploys. On the first deploy Wrangler creates the D1 database `hippie4u` and the R2 bucket `hippie4u-proofs` by name (or connects to them if they already exist), and the Worker creates its tables on its first request.

One thing has to be done by hand, once: in the Cloudflare dashboard open Workers & Pages > hippie4uu > Settings > Variables and Secrets, add a **Secret** named `ADMIN_PASSWORD` (at least 12 characters, a long passphrase is best) and deploy. Until it exists the admin refuses all sign-ins.

To deploy from your own computer instead: `npm ci`, `npx wrangler login`, `npx wrangler secret put ADMIN_PASSWORD`, `npm run deploy`.

Then open `/admin.html`, sign in, press the gear icon and fill in **How customers pay you** (network, number and the name on the account). Until that is filled in, order pages tell customers the details will come on WhatsApp.

## Local development

```sh
npm ci
echo 'ADMIN_PASSWORD="local-test-pass-123"' > .dev.vars   # never commit this file
npm run db:migrate:local
npm run dev                      # http://localhost:8787
npm test                         # API tests against the dev server (in a second terminal)
```

## Products and photos

Products, prices, categories and shoots live in `assets/data/catalog.json`. The API reads prices from the same file, so the price a customer pays can never be changed in the browser.

- Add a product photo as `assets/img/products/<product-id>.jpg` (portrait, about 1000px tall, under 150 KB) and set that product's `img` to the path. Products with `"img": null` are hidden and cannot be ordered.
- Add shoot photos as `assets/img/shoots/<shoot-id>-2.jpg`, `-3.jpg` and list them in the shoot's `photos`.

## How payments are checked

A screenshot can be edited, so the admin is a checklist, not an automatic approval:

1. Open the order under **To check** and compare the amount and transaction ID with your Airtel Money, MTN MoMo or Zamtel statement.
2. Enter the amount you actually received and confirm. This issues the next receipt number (R00001, R00002 ...). If the amount differs from the total, the receipt shows the balance.
3. If the payment is not there, reject with a reason. The customer sees the reason and can upload a new proof.
4. Use **Message with order link** to send the customer their receipt or order page on WhatsApp. This creates a fresh private link and the older one stops working, which also covers customers who lost their link.

The admin warns you when the same screenshot or transaction ID was used on another order.

## Security notes

- Admin: one password stored as a Cloudflare secret, compared in constant time, 5 attempts per 15 minutes per address. Sessions are random, stored hashed in D1, expire after 12 hours, and use `HttpOnly; Secure; SameSite=Strict` cookies. Admin changes also require a same-origin `Origin` header.
- Customer order links carry a random 256-bit token; only its SHA-256 hash is stored. A wrong ref or token returns the same "not found".
- Uploads: 5 MB max, 5 per order, type checked from the file's first bytes (JPG, PNG, WEBP, PDF), stored in a private bucket under a server-chosen name, and only served to a signed-in admin with `nosniff` and a sandboxing CSP.
- Every order change is written to an append-only history table.
- `_headers` sets a strict Content Security Policy and other browser protections for the pages.

Still to do before handling a lot of orders: add Cloudflare Turnstile to checkout if bots start placing fake orders, set a retention period for old screenshots and customer details (Zambia's Data Protection Act 2021 applies to names, phone numbers and addresses), and test restoring the database once with D1 Time Travel (check how many days of restore your Cloudflare plan includes).

## Fonts

Playfair Display and Bricolage Grotesque, self-hosted under the SIL Open Font License (`assets/fonts/`).
