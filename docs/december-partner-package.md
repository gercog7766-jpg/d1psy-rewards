# December partner package — draft deployment checklist

Do not merge or apply to production until the PR checks pass and the owner approves. IRL remains owner-only throughout this package.

## Included
- Connect 3.1.0: browser confirmation with a separate native-client proof, hashed revocable server token, Windows current-user DPAPI, automatic restore from tray/autostart. Device credentials have a 90-day inactivity window; authenticated telemetry renews them when less than 30 days remain. Previous legacy clients retain the 24-hour key route until the new package is published.
- Approved partners have /streamer/connect (download, all six event rules, chat lookback, cooldown, budget, min viewers, trade URL, previous-winner protection, history, channel-specific OBS). Rewards reserve the partner's actual wallet atomically before award; the primary streamer continues the existing payout route.
- Partner giveaways always start a series from the two control UIs. A specifically selected catalog prize is used for the first round, then the existing random-range series logic continues.
- Desktop and mobile Streamers navigation, live streams on the main dashboard.
- Read-only Winterfest participant totals for enabled approved event partners, without donor breakdown or user IDs.
- Donli connection in /streamer/live with the streamer-owned integration key, encrypted with DONLI_ENCRYPTION_KEY or the existing BOSS_DA_ENCRYPTION_KEY. Verify profile/history/realtime-token permissions; connection ownership is unique per Donli streamer ID. The key must be entered only on the site, never in chat, tickets, logs or GitHub.
- Owner-only IRL preview can select a connected partner and a bounded period, set goal and estimated donation ticket tariff, and show verified paid history, total metres at 250 kopecks per metre and recent donor rows. WebSocket wakes the history cache, polling fallback remains. No public page, prize payout or actual ticket grant is enabled.

## SQL prerequisites (manual)
The two SQL patches are under scripts/sql because the Supabase CLI and the production VPS are not available in this environment. They were tested via the PGlite fixture, not applied to production. Apply each in a transaction with ON_ERROR_STOP after approval and before the matching server version is deployed:
1. scripts/sql/partner-donli-credentials.sql — independent RLS-protected service-only credentials/config.
2. scripts/sql/connect-partner-device.sql — requires existing partner wallet reserve and exact round/shared catalog migrations. Preserves prior tables and rewards. Adds device authorization and partner wallet reserve to award transaction.

Take a normal database backup first; verify the active release and required migrations before touching production. No direct writes to the live database have been made.

## Remaining real checks
- After merge the existing Windows workflow publishes the packaged gzip/manifest via its separate commit. Until that occurs, the download can still be 3.0.2. Verify manifest version 3.1.0, download, confirm in browser, restart Windows/client, exercise actual CS2 round and OBS with two approved partner accounts. Revoke a device and confirm it cannot send telemetry.
- A partner must connect their real Donli profile. Register DROPSO as an OAuth app with Donli for no-copy authorization in a later revision; current first release uses the officially supported integration key. Test a genuine small paid donation, duplicate/reconnect behavior and correct selected-channel filtering in private IRL. WebSocket is a wakeup, not payment evidence; the read-only paid history is authoritative. The preview is not a permanent per-event payout ledger.
- The donor nickname supplied by Donli is not a verified Twitch identity. Before enabling actual donation-linked tickets, confirm provider rules and legal eligibility, add verified account attribution / review and durable idempotent settlement. Current ticket values are clearly marked estimates only.
- Leave /irl and /api/admin/irl/publish unregistered. Owner reviews the private preview before any public release.
