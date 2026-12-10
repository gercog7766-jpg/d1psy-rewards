# DROPSO LIVE CONTROL — staged design

## Purpose
Viewer spends existing coins on a streamer-approved action. No partner payout or coin reward; successful actions permanently consume coins. Do not publish until explicitly approved. Build on existing authenticated streamer dashboard, approved broadcaster profiles, wallet ledger/bank lock convention and OBS Browser Source. No access to OBS control APIs or game input injection in stage 1.

## Viewer
Choose an online, opted-in streamer, see permitted action tiles with fixed price, description, cooldown and optional bounded text. Confirm exact current price, then see request status (awaiting approval, queued, playing, completed, rejected/refunded). No purchase when stream or consumer heartbeat is stale, disabled or queue full. Personal history; no refund claim based solely on client state.

## Streamer
Dedicated Live Control dashboard (owner and approved enabled partners; no cross-channel access). Master enable/pause/emergency stop; configurable price, category, duration 3–20 seconds, volume 0–100% (default 35%, independent master ceiling), position, theme and media per action; approve/reject user-entered messages and manual challenges. Queue and history, preview, test alert free, rotate private widget credential. Global admin can disable a channel/action and audit; no viewer-controlled OBS commands. No arbitrary external URLs, HTML, SVG, remote scripts or autoplay user-generated uploads. Store vetted assets scoped to channel, validate and transcode images/audio/video; cap byte size, duration, resolution and rate; use only authorized media. Store static content away from executable origin for production.

## OBS
One transparent 1920×1080 Browser Source per channel; private revocable playback capability (not broadcaster login or admin session). Separate control and read/playback rights. Each alert has a unique ID, snapshot of action settings/price/media, one active consumer lease, queue sequence and bounded deadline. No overlapping audio. Silence when idle; stop pauses queue. Source readiness/heartbeat, explicit ready/start/finish/error acknowledgements; distinguish render confirmation from proof of actual broadcast. Audio autoplay, source visibility and scene behavior must be tested in real OBS. Never rely on heartbeat alone as proof of display.

## Accounting and failure policy (not implemented in preview)
Atomic SQL purchase: idempotency key scoped to actor, lock wallet user then channel queue, settle existing bank obligations, verify available balance, channel readiness, action revision/price, cooldown, capacity; insert debit and request together. No new negative balance. For manual challenge/UGC, moderation required before delivery; reject, expired unstarted or failed-before-start request receives exactly one compensating credit under same wallet lock. Completed requests burn the debit. After start with missing acknowledgement, flag for admin reconciliation; never blindly replay paid alert or automatically double-refund an uncertain playback. Persistent queue/outbox, lease expiry and recovery with verified transitions; refunds audited and independent of browser. Manual challenge completion explicitly confirmed by streamer, alert playback is not challenge completion. No arbitrary escrow transfer, no payouts. Account restrictions honored. Initial limits: one active per channel, 10 queued, 60s/user/channel cooldown, 10s global gap, 5min pending deadline; configurable with bounded values; no artificial scarcity. Keep test events entirely outside economy.

## Release steps
1. Closed owner-only preview, synthetic alert and local media testing. Ephemeral test widget capability, no DB, no economy. Initial demo only.
2. Persistent per-channel configuration and vetted media storage, approved-partner permissions, real authenticated OBS queue with heartbeat and lease, tests.
3. Atomic checkout and refunds, moderation, pilot owner/one partner; observe failures and actual coin burn. Verify live OBS audio/video and reconnect.
4. Public catalog and partner rollout only on approval. Metrics: unique users, paid actions, net coin burn (debits minus refunds), refund/error rates, queue delays, return visits. Avoid claiming retention improvement before measurement.

## Stage 1 limitations
Demo URLs expire, in-memory state disappears on restart. Only owner can trigger test; local user-selected files stay in preview browser and cannot transfer to remote OBS; test OBS plays built-in animation and original synthesized chime. No persistent media upload, real customer requests, public catalog, wallet access or partner enablement.
