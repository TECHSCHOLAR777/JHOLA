# Deploying Jhola for free

Researched 2026-11-15 from vendor docs where fetchable (linked). Free tiers change often; re-check before signing up.

## What Jhola needs

- One long-lived Node process: in-memory jobs, SSE streams of 5-15 min, agent polling up to 10 min, login windows up to 15 min.
- Disk that survives restarts (`JHOLA_DATA_DIR`: profile IDs, settings, jobs history).
- HTTPS, env secrets, no sleeping while a job runs.
- Low traffic, one household.

Serverless is out (timeouts). Anything that sleeps or has an ephemeral disk is a poor fit.

## Comparison

| Host | Always on? | Disk on free | RAM | Near India | Card | Verdict |
|---|---|---|---|---|---|---|
| **Oracle Always Free VM** | Yes, but idle VMs can be reclaimed ([doc](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)) | Yes, 200 GB boot+block total | A1 Arm: 2 OCPU / 12 GB total (cut from 4/24 — doc now says 2/12). AMD micro: 2 x 1 GB | Mumbai / Hyderabad if chosen as home region | Yes (verification, not charged) | **Primary** |
| **GCP e2-micro** | Yes | Yes, 30 GB standard disk | 1 GB | US only (Oregon, Iowa, S. Carolina); 1 GB/mo egress free ([doc](https://docs.cloud.google.com/free/docs/free-cloud-features)) | Yes | **Fallback** |
| Render free | Sleeps after 15 min without inbound traffic; 750 h/mo | No (ephemeral) | 512 MB | Singapore | Unclear | No: sleeps, loses disk ([doc](https://render.com/docs/free)) |
| Koyeb free | Sleeps after 1 h idle, can't disable | No volumes | 512 MB, 0.1 vCPU | Frankfurt / Washington only | Yes ([FAQ](https://www.koyeb.com/docs/faqs/pricing)) | No: sleep, no disk, tiny CPU. Koyeb is being acquired by Mistral (Feb 2026) |
| Fly.io | n/a | Volumes $0.15/GB | 256 MB+ | Mumbai | Yes after trial | No free tier for new orgs; trial is $1 / 7 days ([doc](https://docs.fly.io/about/pricing)) |
| Railway | n/a | Trial only | 1 GB | Singapore | Unclear | $5 one-time trial, 30 days; then $1/mo credit ([doc](https://docs.railway.com/reference/pricing/free-trial)) |
| Northflank Sandbox | "Always on, no sleeping" | Volumes listed, limits not stated | Limited | Not confirmed | Page contradictory | Worth a look later; 2 services, unverified limits ([pricing](https://northflank.com/pricing)) |
| Zeabur free | Auto-sleeps when idle | Not stated | Small | No India region found | No | No ([doc](https://zeabur.com/docs/pricing/free-plan)) |
| Hugging Face Spaces | Sleeps | No | 16 GB | n/a | n/a | Out: Docker Spaces now need a paid plan ([doc](https://huggingface.co/docs/hub/spaces-overview)) |
| AWS free plan | 6 months, then closes | EBS | small | Mumbai | Yes | Not free long term: $100-200 credit, account closes after 6 months ([page](https://aws.amazon.com/free/)) |
| Azure | Trial credit only | - | - | - | Yes | Not free long term (not checked in detail) |
| Self-host + Cloudflare Tunnel | If the machine stays on | Yes | Yours | Yes | No for tunnel | Good backup; needs a spare always-on PC. Tunnel needs SSE heartbeat (see below) |
| Glitch-like hosts | - | - | - | - | - | Glitch ended hosting in 2025 (from memory, not re-checked); skipped |

Not verified against primary pages: Render card requirement, Oracle Mumbai capacity (A1 often shows "out of host capacity"), Azure terms.

## Recommendation

**Primary: Oracle Cloud Always Free VM in Mumbai or Hyderabad.**
It is the only free option that is truly always-on with a real disk, no request timeout and enough RAM (Jhola needs under 300 MB; playwright-core only talks CDP to TinyFish's remote browser). Home region is permanent, so pick Mumbai/Hyderabad at signup.

Risks:
- Idle reclaim: an instance is idle if over 7 days CPU p95 < 20%, network < 20% and (A1 only) memory < 20%. Jhola will look idle. Fix: upgrade the account to Pay As You Go. Always Free resources stay free, and PAYG removes the reclaim. Set a budget alert at Rs 1 as a guard.
- "Out of host capacity" when creating A1. Retry, try another availability domain, or use an AMD micro (1 GB is enough for Jhola; add 1 GB swap).
- Free-tier terms can change; keep backups off the VM.

**Fallback: GCP e2-micro (us-central1 or us-west1)** with the same `docker-compose.yml`. Always on, 30 GB disk, 1 GB RAM (add swap). Latency from India is ~250 ms, fine for a job UI. Egress over 1 GB/mo costs about $0.12/GB; Jhola is mostly text but `/shots` images add up, so watch it. Needs a card.

**No-cloud fallback:** run `docker compose` on any always-on home PC and expose it with a Cloudflare Tunnel (free). Cloudflare closes proxied connections that send no bytes for ~100 s, so the SSE endpoint must send a `: ping` comment every 20-30 s (ask the backend session to confirm this exists). Set `Content-Type: text/event-stream` or the stream is buffered ([doc](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/troubleshoot-tunnels/common-errors/)).

## Step-by-step: Oracle VM

Steps marked **(you)** need the owner's login or card.

1. **(you)** Sign up at https://www.oracle.com/cloud/free/. Choose home region **India South (Mumbai)** or **India South (Hyderabad)**. Cannot be changed later.
2. **(you)** Console: Compute > Create instance. Image Ubuntu 24.04. Shape `VM.Standard.A1.Flex` 2 OCPU / 12 GB (or `VM.Standard.E2.1.Micro`). Boot volume 50 GB. Upload your SSH public key. Keep the public IPv4.
3. **(you)** Networking: VCN > Security List > add ingress TCP 80 and 443 from 0.0.0.0/0. Leave 22 as is.
4. **(you)** Billing: upgrade to Pay As You Go (stops idle reclaim). Add a budget alert.
5. SSH in and install Docker:
   ```bash
   ssh ubuntu@<public-ip>
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker ubuntu && newgrp docker
   # Ubuntu images on Oracle block 80/443 in iptables:
   sudo iptables -I INPUT 6 -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
6. Get the code onto the VM (`git clone` your repo) and `cd jhola`.
7. Configure:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Set the variables in the next section. For HTTPS without owning a domain, use `SITE_ADDRESS=<ip-with-dashes>.sslip.io` (e.g. `129-154-1-2.sslip.io`). With a domain, add an A record to the VM IP and use that name.
8. Start: `docker compose up -d --build`. Open `https://<SITE_ADDRESS>`, enter the password.
9. **(you)** Caretaker logs in to Blinkit, Zepto and Instamart through the in-app login window.
10. Set up backups (below).

Update later: `git pull && docker compose up -d --build`.

## Env vars

| Var | Required | Notes |
|---|---|---|
| `TINYFISH_API_KEY` | yes | From https://agent.tinyfish.ai/api-keys |
| `APP_PASSWORD` | yes | Shared household password (backend session) |
| `SESSION_SECRET` | yes | Random: `openssl rand -hex 32` |
| `SITE_ADDRESS` | yes (compose) | Domain or `<ip>.sslip.io` for Caddy |
| `HOST` | set by Dockerfile | `0.0.0.0` |
| `PORT` | set by Dockerfile | `4321` |
| `JHOLA_DATA_DIR` | set by Dockerfile | `/data` (named volume `jhola-data`) |

Never commit `.env`. It is in `.dockerignore` and should be in `.gitignore`.

## Keeping it awake

Oracle and GCP VMs do not sleep. Only the idle-reclaim rule matters on Oracle; PAYG removes it. Do not install CPU burners.
If you ever use a sleeping host (Render, Koyeb), a pinger on `/healthz` every 10 min (UptimeRobot free) delays sleep but does not fix the lost disk. Not recommended.

## Backups of `/data`

`/data` is the named volume `jhola-data`. It holds TinyFish profile IDs (re-creating them means re-logging into all three apps), settings and job history.

Nightly local snapshot, keep 14:
```bash
sudo mkdir -p /var/backups/jhola
cat <<'EOF' | sudo tee /etc/cron.d/jhola-backup
15 3 * * * ubuntu docker run --rm -v jhola_jhola-data:/data:ro -v /var/backups/jhola:/out alpine sh -c 'tar czf /out/jhola-$(date +\%F).tgz -C /data . && ls -t /out/jhola-*.tgz | tail -n +15 | xargs -r rm'
EOF
sudo chown ubuntu /var/backups/jhola
```
(The volume name is `<folder>_jhola-data`; check with `docker volume ls`.)

Off-VM copy (free): from your PC, `scp ubuntu@<ip>:/var/backups/jhola/jhola-$(date +%F).tgz .` weekly, or push to Cloudflare R2 (10 GB free, 1 M writes/mo; [pricing](https://developers.cloudflare.com/r2/pricing/)) with `rclone`.

Restore:
```bash
docker compose stop jhola
docker run --rm -v jhola_jhola-data:/data -v $PWD:/in alpine sh -c 'cd /data && tar xzf /in/jhola-YYYY-MM-DD.tgz'
docker compose start jhola
```

## If you must use a host without a disk

Not needed for the primary or fallback. If you later pick Render/Koyeb/HF-style hosting, `lib/store.js` (readJSON/writeJSON by filename, ~17 lines) is the only persistence seam. Proposal, not implemented:

- **Turso (libSQL)**: free 5 GB, 500 M reads / 10 M writes a month, 100 DBs ([pricing](https://turso.tech/pricing); page contradicts itself on card). One table `kv(name TEXT PRIMARY KEY, json TEXT)`. `readJSON`/`writeJSON` become `SELECT`/`INSERT OR REPLACE`. Change: ~25 lines plus `@libsql/client` dependency, and both functions turn async, so every caller (`await`) in `server.js` and `lib/*` changes. That ripple is the real cost, not the store file.
- **Cloudflare R2**: same shape, one JSON object per filename via S3 API; also async, needs `@aws-sdk/client-s3` (heavy). Better as backup target than live store.
- **Cheapest trick**: keep sync `readJSON`/`writeJSON` on local disk as a cache, and add async write-behind to Turso/R2 plus a restore-on-boot step. Callers stay unchanged. About 40 lines. Still loses in-flight jobs on sleep, so only helps profile IDs and settings.

## Not verified

No Docker on the machine that wrote this, so `docker build` was not run. First `docker compose up --build` on the VM is the real test. `/healthz` and `HOST` support come from the backend session; the healthcheck fails until that lands.
