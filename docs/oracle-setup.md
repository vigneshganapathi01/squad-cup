# Oracle setup: what the owner does (step by step)

> **Changed on 14 Dec 2026:** the database is now **Supabase Postgres** (project `squad-cup`, schema `arena`):
> follow `docs/supabase-setup.md` for it. Steps 2–3 and 5–6 below (HeatWave network, database, MySQL users,
> SSH tunnel) are **no longer needed**. Steps 1 and 4 (account and the free VM) still apply later, if the API is
> hosted on an Oracle VM; that hosting choice is still open.

You do these steps yourself in the Oracle Cloud console. Claude never sees or types your passwords or keys.
When you finish, tell Claude which steps are done. Claude then runs the migrations and tests the API with you.

Time needed: about 1–2 hours. Cost: $0 (Always Free), if you pick only the "Always Free" options.

> Check before you start: Oracle's free allowances change. Open Oracle's "Always Free Resources" page and confirm that
> the HeatWave MySQL.Free shape, the Ampere A1 VM and 20 GB of Object Storage are still free in your region.

## 1. Account and home region
1. Sign up at cloud.oracle.com (a card is needed for identity checks; Always Free items are not charged).
2. **Home region:** pick **India South (Hyderabad)** or **India West (Mumbai)**. This cannot be changed later, and Always Free
   HeatWave works only in the home region.
3. Turn on multi-factor sign-in for your account.

## 2. Network (VCN)
1. Networking → Virtual Cloud Networks → **Start VCN Wizard** → "Create VCN with Internet Connectivity".
   Name it `justice-vcn`. It makes a **public subnet** (for the VM) and a **private subnet** (for the database).
2. Public subnet security list, ingress rules:
   - TCP **80** and **443** from `0.0.0.0/0` (website traffic to Caddy).
   - TCP **22** from **your own IP only** (`<your-ip>/32`), not from everywhere.
3. Private subnet security list, ingress rule:
   - TCP **3306** from the **public subnet's CIDR** only (e.g. `10.0.0.0/24`). Nothing else.
4. Do **not** add any rule that opens 3306 or 6379 to the internet.

## 3. HeatWave MySQL (Always Free)
1. Databases → HeatWave MySQL → **Create DB system** → switch on **Always Free**.
2. Shape: `MySQL.Free`. Subnet: the **private** subnet. No public IP.
3. Admin user name and password: choose your own, keep them in your password manager.
4. Backups: keep automatic backups on.
5. When it is Active, note its **private IP** (Connections tab).

## 4. The VM (Always Free)
1. Compute → Instances → **Create instance**.
2. Image: Ubuntu 24.04. Shape: **Ampere A1 Flex** (Always Free eligible), e.g. 2 OCPU / 12 GB, or what the free page allows.
3. Subnet: the **public** subnet, with a public IP. Add your SSH public key.
4. On the VM:
   ```bash
   sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 mysql-client
   sudo usermod -aG docker ubuntu
   # Ubuntu images on Oracle block ports with iptables: open 80 and 443
   sudo iptables -I INPUT 6 -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
5. Keep the VM busy (the API and worker run all the time). Oracle may stop Always Free VMs that stay idle for 7 days.

## 5. Database users
1. Copy `infrastructure/database/create-users.sql` to the VM. Replace the three `CHANGE_ME_*` passwords with long random
   ones (`openssl rand -base64 32`), and save them in your password manager.
2. Run it from the VM:
   ```bash
   mysql --ssl-mode=REQUIRED -h <db-private-ip> -u <admin-user> -p < create-users.sql
   ```
3. Delete the edited copy from the VM afterwards.

## 6. Local development access (SSH tunnel)
From your Mac, this makes the private database reachable on `127.0.0.1:3307` while the command runs:
```bash
ssh -N -L 3307:<db-private-ip>:3306 ubuntu@<vm-public-ip>
```
Then create `apps/api/.env` from `apps/api/.env.example` and fill in your values:
- `DATABASE_URL`: `app_user`, `127.0.0.1:3307`, database `esports_dev`;
- `DB_SSL_MODE=require` (through the tunnel the certificate name won't match `127.0.0.1`);
- `JWT_ACCESS_SECRET`: a new long random string.

For migrations use the `migrate_user` address in `DATABASE_URL` for that command only. Prisma's migration tool reads TLS
settings from the address itself, so through the tunnel add `?sslaccept=accept_invalid_certs` to that address
(on the VM, inside the private network, use `?sslaccept=strict` if the certificate checks pass).

## 7. First run (Claude can do this with you, once 1–6 are done)
```bash
npm install
npm run build -w @justice/api
npm run db:migrate:deploy -w @justice/api        # creates the 29 tables (uses migrate_user)
SEED_ADMIN_EMAIL=<your-email> npm run db:seed -w @justice/api   # prints a one-time link to set your admin password
npm run dev:api        # API on http://localhost:4000
npm run dev:web        # website on http://localhost:3000
```

## 8. Object Storage (next phase)
Not needed yet. When the screenshot/logo upload phase starts: create the private buckets listed in
`infrastructure-options.md` §0c, and a dynamic group + policy so the VM can use them without stored keys.

## What not to do
- Don't give the database a public IP or open port 3306/6379 to the internet.
- Don't put passwords in git, in chat, or in the docs.
- Don't create a second "Always Free" DB system (only one is allowed per account).
