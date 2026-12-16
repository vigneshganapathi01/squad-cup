# Staff password: forgot it, or locked out

- Passwords need at least 10 characters.
- 5 wrong tries lock a login for 15 minutes. It opens again by itself; choosing a new password opens it at once.

## Normal way (needs email switched on)

Staff login → **Forgot password?** → type your staff email → **Email me a reset link**. The link works once, for 2 hours.
The same answer shows for every email, so the page can't be used to find out who is staff.

## Owner's way (works without email)

Run this in Terminal on this Mac, from the `free-fire-template` folder. Put the staff email in place of
`your-staff-email` first. It opens a one-time link in your browser; choose a new password there. Don't share the link.

```bash
cd apps/api && CA="$(mktemp)" && gcloud secrets versions access latest --secret arena-db-ca --project don-justice-ocr > "$CA" && npm run build >/dev/null && DATABASE_URL="$(gcloud secrets versions access latest --secret arena-database-url --project don-justice-ocr)" DB_SSL_MODE=verify DB_SSL_CA="$CA" STAFF_EMAIL="your-staff-email" WEB_URL="https://www.justicearena.org" npm run -s staff:link | grep -o "https://[^ ]*" | xargs open; rm -f "$CA"; cd ../..
```

It only works for an existing staff login, and each use is written to the activity log.

## Admins (Admin → Admins)

Only the super admin (`official@justicearena.org`) sees this page. Adding a person (name, email, number) makes an Admin ID
(AD-0002 …) and emails them their login and a first password. That password only opens "Set your password", so the one in the
inbox stops working after the first sign-in. **Edit** changes the details, sends a new password, or stops the access at once.
Admins can use everything except Ads & sponsors and this page; the server refuses both too, not only the menu.
