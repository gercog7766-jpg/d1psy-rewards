# Closed Steam key catalog (stage 1)

- Owner only: /admin/steam-keys. The public catalog, home banner and coin checkout are deliberately absent.
- Create draft title and price, upload JPG/PNG/WebP (client generates a 600 × 900 JPEG), import keys in batches of up to 100. Save-all executes the separate metadata, cover and import writes and reports completed steps if a later step fails.
- Preview a draft using current title, price and selected cover; preview all non-archived saved games. The buy control is disabled. Preview styles are a starting point for the later public release.
- Edit title, price, cover, add stock. Remove is reversible: deleted games are hidden by default and cannot issue or import keys until restored. Key history and unused encrypted stock are preserved. Previously issued titles are immutable snapshots.
- Manual grant is free and irreversible. User can retrieve only their own keys at /account/steam-keys. Issued does not mean redeemed in Steam.
- Apply scripts/sql/steam-key-store-admin.sql once, with a verified DB backup, before enabling the code. Configure STEAM_KEYS_ENCRYPTION_KEY as a stable independently generated 32-byte hex secret (64 hex chars), backed up securely outside the database. Never send it in chat, place it in git or rotate it without a migration. The vault fingerprint rejects a wrong secret after initial import. Telegram is disabled unless STEAM_KEYS_TELEGRAM_ENABLED=1 and the existing relay is updated; /keys is a private explicit request, not a purchase or push notification.
- Stage 2 requires separate authorization, public safe projection, atomic coin checkout and purchase receipts with balance locks, inventory limits and release tests. No balance changes in this stage. Only legally sourced transferable keys should be imported.
