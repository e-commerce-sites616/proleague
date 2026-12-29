import type { CompletedMatch, FormEntry, OddsSelection, PlayerMatch } from './types.js';
export declare function teamForm(teamId: string, matches: CompletedMatch[]): FormEntry[];
export declare function calculateMatchOdds(homeId: string, awayId: string, matches: CompletedMatch[], margin?: number): OddsSelection[];
export declare function calculatePlayerProps(playerId: string, history: PlayerMatch[], margin?: number): OddsSelection[];
