export type CompletedMatch = {
    id: string;
    homeTeamId: string;
    awayTeamId: string;
    homeGoals: number;
    awayGoals: number;
    playedAt: string;
    status: 'completed';
};
export type PlayerMatch = {
    matchId: string;
    playedAt: string;
    minutes?: number;
    goals?: number;
    assists?: number;
    shots?: number;
    cards?: number;
    cleanSheet?: boolean;
};
export type FormEntry = {
    matchId: string;
    opponentId: string;
    playedAt: string;
    goalsFor: number;
    goalsAgainst: number;
    result: 'W' | 'D' | 'L';
};
export type OddsSelection = {
    market: string;
    selection: string;
    probability: number;
    odds: number;
    inputs: Record<string, unknown>;
};
export type TeamFormInput = {
    teamId: string;
    matches: CompletedMatch[];
    home?: boolean;
    priorGoalsFor?: number;
    priorGoalsAgainst?: number;
};
