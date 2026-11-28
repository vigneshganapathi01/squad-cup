# WhatsApp messages to captains (Meta WhatsApp Cloud API)

The site can send the captain messages from **Admin → WhatsApp** automatically, the same way the login emails go out through Brevo. The database does the sending, so the Meta key never reaches the browser.

- **Who gets messages:** only captains who ticked **"Send our Team ID and match updates to the captain's WhatsApp"** when they registered.
- **Passwords:** never sent on WhatsApp. They stay in the email.
- **Cost:** about ₹0.115 + 18% GST per message (Meta's India utility rate), so about ₹75 for a 264-team tournament with 2 messages each. There is no monthly fee.
- **Until it is set up:** the page shows "Not set up" and the manual **Send** buttons work as before.

---

## 1. What the owner does in Meta (one time)

1. **Get a phone number** used only for this, ideally a new SIM.
   - It must **not** be on the WhatsApp or WhatsApp Business app; delete it there first.
   - It must receive an SMS or a call for the code.
2. **Create the Meta accounts:**
   - Register at developers.facebook.com.
   - Create an app with the use case **"Connect with customers through WhatsApp"**, and create or pick the business portfolio (e.g. "Don Justice Esports").
3. **Test first:** in the app go to **WhatsApp → API Setup**. Meta gives a free **test number**; send a test message to your own phone.
4. **Add the real number:** add it, set the **display name** (e.g. "Justice Cup") and the 6-digit PIN.
5. **Add a payment method:** Meta Business Suite → **Billing Hub**.
   - **UPI** = prepaid; a **card** = monthly invoice.
   - You can't switch later.
6. **Submit the two templates** in section 2 (WhatsApp Manager → Message templates → Create). Review takes up to 24 hours.
7. **Make a permanent token:**
   - Go to Business Settings → **System users** → Add, and give it the app and the WhatsApp account with full control.
   - Click **Generate token** with `whatsapp_business_messaging` and `whatsapp_business_management`.
   - Copy it once.
8. *(Optional, recommended)* **Business verification** (Business Settings → Security Centre). New accounts can message only **250 different people per 24 hours**. Verification raises this to 2,000.

## 2. The three templates (category: **Utility**, language: **English**)

**Name: `team_registered`**. Sent automatically right after registration, if the captain opted in. It needs `team-accounts.sql` too.
```
Hi {{1}}, your team {{2}} is registered for {{3}}.
Team ID: {{4}} · Temporary password: {{5}}
Log in on My Team and set your own password.
```
Example values for review:
- `{{1}}` THxRavi
- `{{2}}` Team Thunder
- `{{3}}` Justice Cup Season 2
- `{{4}}` FF-0001
- `{{5}}` Xk7mPq2Rta

Meta may refuse a template that carries a password. If it does, the email still has the password, and the pop-up only says "WhatsApp" when a message really went out.

Meta does not allow a variable at the very start or end of a template, so the wording below keeps fixed text around them. The site fills the variables in this exact order.

**Name: `team_approved`**
```
Hi {{1}}, your team {{2}} is approved for {{3}} ✅
Team ID: {{4}} · Slot: {{5}}
Your login password has been sent to your email. Open My Team on the website to see your group and matches.
```
Example values for review:
- `{{1}}` THxRavi
- `{{2}}` Team Thunder
- `{{3}}` Justice Cup Season 2
- `{{4}}` FF-0001
- `{{5}}` 12

**Name: `team_update`**
```
Hello from the Justice Cup organisers. Update for team {{1}}: {{2}}
Check My Team on the website for full details.
```
Example values for review:
- `{{1}}` Team Thunder
- `{{2}}` Stage 2: you are in Group B, Slot 4. First match 2 Jan, 6:00 PM.

The update template carries group placements, room IDs, results, complaint answers and group invite links. If Meta rejects it as too general, make one template per message type and tell Claude to map each type to its own template.

## 3. Database (the owner runs this, like the other SQL files)

1. In Supabase → **SQL Editor**, run `supabase/whatsapp.sql`. Run it after `admin-passwords.sql`; it is safe to run again.
2. In Supabase → **Project Settings → Vault**, add two secrets:

   | Name | Value |
   |---|---|
   | `whatsapp_token` | the permanent System User token from step 1.7 |
   | `whatsapp_phone_id` | the **Phone number ID** from the Meta app → WhatsApp → API Setup (a long number, not the phone number itself) |

3. *(Optional)* settings in the `settings` row, under `data.wa`. You only need them if you change the defaults:
   - `tplApproved`: default `team_approved`
   - `tplUpdate`: default `team_update`
   - `lang`: default `en`
   - `cap`: daily limit, default `240`
   - `apiVersion`: default `v24.0`
4. **Re-run the security checks** (SECURITY-AUDIT.md). As a visitor (public key), confirm that:
   - reading `wa_log` returns 0 rows;
   - calling `wa_secret`, `wa_send_note`, `admin_wa_send`, `admin_wa_status` and `admin_wa_log` is refused;
   - `register_team_wa` registers a test team, with `wa_opt_in` true only when the tick was on.

   Then delete the test team.

No change to `vercel.json` is needed: the browser only talks to Supabase; the database talks to Meta.

## 4. Using it

1. Approve teams as usual. Each approval queues an "approved" message.
2. Go to **Admin → WhatsApp**. The **Automatic sending** card shows:
   - **Ready**;
   - how many were sent in the last 24 hours, out of the cap;
   - how many captains opted in.
3. Click **Send N automatically**. Only opted-in captains are sent; the others stay queued for the manual **Send** button.
4. Open the **Delivery log**: **Accepted** means Meta took the message. Anything else shows Meta's error, for example:
   - template not approved;
   - number not on WhatsApp;
   - payment method missing.
5. A message you mark **Failed** can be sent again with **Retry automatically**.

## 5. Files

- `supabase/whatsapp.sql`:
  - the opt-in column, `wa_log`, the sending function and the admin functions;
  - the registration wrappers `register_team_wa` / `register_wildcard_wa`.
- `cloud.js`:
  - registration calls the new wrappers and falls back to the old functions until the SQL is run;
  - `waStatus`, `waSend`, `waLog`.
- `app.js`:
  - the opt-in tick on both registration forms;
  - the Automatic sending card;
  - the opt-in badge and the retry button.

The offline demo marks messages as sent without sending anything.
