export function visiblePredictionTournament(tournament: unknown) {
  return String(tournament || '').trim().toLowerCase() !== 'iem beijing';
}

/** Archived tournament cards are hidden only in the player list, never in admin or claims. */
export function visiblePlayerPredictionTournament(tournament: unknown) {
  return visiblePredictionTournament(tournament)&&String(tournament||'').trim().toLowerCase()!=='blast rivals 2026 season 2';
}
