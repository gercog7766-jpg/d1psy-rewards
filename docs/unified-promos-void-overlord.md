# Unified promos and VOID OVERLORD rollout

- Owner and partner promo codes use 3–32 ASCII letters, numbers, underscores or hyphens, normalized to uppercase. ADV26- remains reserved for Advent.
- Legacy STR- partner codes remain valid until their existing expiry/usage limits; no campaign is renamed, reset or moved.
- A service-role-only namespace registry prevents cross-source duplicates transactionally, including concurrent creates. Same-source owner reuse keeps its previous lifecycle; partner codes retain their existing unique constraint. Historical names cannot move between funding systems.
- Redemption uses a database lookup, not the STR- prefix. Existing origin checks, auth, partner wallet reservation, per-user use limits and refund logic remain.
- VOID OVERLORD: owner default 50,000 HP, 5,000 coins, 25,000 XP; same existing optional coin and XP overrides. Partner dashboard: fixed 50,000 HP, suggested 5,000 coins, existing customizable and fully reserved wallet-funded coin pool. Partner raids remain coin-only (no new XP minting).
- Artwork: public/live-boss/759.webp (transparent version of supplied artwork), available in player arena, account banner, admin and OBS, and partner arena and preview.

Before deployment: verify all GitHub checks; confirm previous release has completed; back up the live database; apply scripts/sql/unified-promo-codes.sql, scripts/sql/void-overlord-owner.sql, scripts/sql/void-overlord-partner.sql in one transaction using psql -v ON_ERROR_STOP=1 -1. The schema scripts expand validation, do not rename old codes, and do not alter active raid progress or award totals. An existing cross-source collision or unexpected stored function definition aborts the transaction. Apply only from the reviewed commit; do not merge until SQL succeeds. Then verify /health reports the new release and test the dashboard/OBS without starting a live raid or issuing real rewards.

The preceding December package and Connect 3.1 release are included in the branch base. Do not reapply their migrations.
