import { z } from 'zod';
export declare const TeamSchema: z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
    name: z.ZodString;
    slug: z.ZodString;
    shortName: z.ZodOptional<z.ZodString>;
    crestUrl: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    primaryColor: z.ZodDefault<z.ZodString>;
    secondaryColor: z.ZodDefault<z.ZodString>;
    bio: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    name: string;
    slug: string;
    primaryColor: string;
    secondaryColor: string;
    bio: string;
    id?: string | undefined;
    shortName?: string | undefined;
    crestUrl?: string | null | undefined;
}, {
    name: string;
    slug: string;
    id?: string | undefined;
    shortName?: string | undefined;
    crestUrl?: string | null | undefined;
    primaryColor?: string | undefined;
    secondaryColor?: string | undefined;
    bio?: string | undefined;
}>;
export declare const PlayerSchema: z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
    teamId: z.ZodString;
    name: z.ZodString;
    position: z.ZodOptional<z.ZodString>;
    shirtNumber: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    active: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    name: string;
    teamId: string;
    active: boolean;
    id?: string | undefined;
    position?: string | undefined;
    shirtNumber?: number | null | undefined;
}, {
    name: string;
    teamId: string;
    id?: string | undefined;
    position?: string | undefined;
    shirtNumber?: number | null | undefined;
    active?: boolean | undefined;
}>;
export declare const MatchdaySchema: z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
    number: z.ZodNumber;
    name: z.ZodOptional<z.ZodString>;
    startsAt: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    number: number;
    id?: string | undefined;
    name?: string | undefined;
    startsAt?: string | undefined;
}, {
    number: number;
    id?: string | undefined;
    name?: string | undefined;
    startsAt?: string | undefined;
}>;
export declare const FixtureSchema: z.ZodEffects<z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
    matchdayId: z.ZodString;
    homeTeamId: z.ZodString;
    awayTeamId: z.ZodString;
    kickoffAt: z.ZodString;
    status: z.ZodDefault<z.ZodEnum<["scheduled", "live", "completed", "postponed", "cancelled"]>>;
}, "strip", z.ZodTypeAny, {
    status: "completed" | "scheduled" | "live" | "postponed" | "cancelled";
    matchdayId: string;
    homeTeamId: string;
    awayTeamId: string;
    kickoffAt: string;
    id?: string | undefined;
}, {
    matchdayId: string;
    homeTeamId: string;
    awayTeamId: string;
    kickoffAt: string;
    id?: string | undefined;
    status?: "completed" | "scheduled" | "live" | "postponed" | "cancelled" | undefined;
}>, {
    status: "completed" | "scheduled" | "live" | "postponed" | "cancelled";
    matchdayId: string;
    homeTeamId: string;
    awayTeamId: string;
    kickoffAt: string;
    id?: string | undefined;
}, {
    matchdayId: string;
    homeTeamId: string;
    awayTeamId: string;
    kickoffAt: string;
    id?: string | undefined;
    status?: "completed" | "scheduled" | "live" | "postponed" | "cancelled" | undefined;
}>;
export declare const PlayerStatsSchema: z.ZodObject<{
    playerId: z.ZodString;
    minutes: z.ZodDefault<z.ZodNumber>;
    goals: z.ZodDefault<z.ZodNumber>;
    assists: z.ZodDefault<z.ZodNumber>;
    shots: z.ZodOptional<z.ZodNumber>;
    yellowCards: z.ZodDefault<z.ZodNumber>;
    redCards: z.ZodDefault<z.ZodNumber>;
    cleanSheet: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    goals: number;
    assists: number;
    playerId: string;
    minutes: number;
    yellowCards: number;
    redCards: number;
    cleanSheet: boolean;
    shots?: number | undefined;
}, {
    playerId: string;
    goals?: number | undefined;
    assists?: number | undefined;
    shots?: number | undefined;
    minutes?: number | undefined;
    yellowCards?: number | undefined;
    redCards?: number | undefined;
    cleanSheet?: boolean | undefined;
}>;
export declare const ResultSchema: z.ZodObject<{
    homeGoals: z.ZodNumber;
    awayGoals: z.ZodNumber;
    playerStats: z.ZodDefault<z.ZodArray<z.ZodObject<{
        playerId: z.ZodString;
        minutes: z.ZodDefault<z.ZodNumber>;
        goals: z.ZodDefault<z.ZodNumber>;
        assists: z.ZodDefault<z.ZodNumber>;
        shots: z.ZodOptional<z.ZodNumber>;
        yellowCards: z.ZodDefault<z.ZodNumber>;
        redCards: z.ZodDefault<z.ZodNumber>;
        cleanSheet: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        goals: number;
        assists: number;
        playerId: string;
        minutes: number;
        yellowCards: number;
        redCards: number;
        cleanSheet: boolean;
        shots?: number | undefined;
    }, {
        playerId: string;
        goals?: number | undefined;
        assists?: number | undefined;
        shots?: number | undefined;
        minutes?: number | undefined;
        yellowCards?: number | undefined;
        redCards?: number | undefined;
        cleanSheet?: boolean | undefined;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    homeGoals: number;
    awayGoals: number;
    playerStats: {
        goals: number;
        assists: number;
        playerId: string;
        minutes: number;
        yellowCards: number;
        redCards: number;
        cleanSheet: boolean;
        shots?: number | undefined;
    }[];
}, {
    homeGoals: number;
    awayGoals: number;
    playerStats?: {
        playerId: string;
        goals?: number | undefined;
        assists?: number | undefined;
        shots?: number | undefined;
        minutes?: number | undefined;
        yellowCards?: number | undefined;
        redCards?: number | undefined;
        cleanSheet?: boolean | undefined;
    }[] | undefined;
}>;
export declare const AccountSchema: z.ZodObject<{
    username: z.ZodString;
    displayName: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    username: string;
    displayName?: string | undefined;
}, {
    username: string;
    displayName?: string | undefined;
}>;
export declare const NewsSchema: z.ZodObject<{
    title: z.ZodString;
    slug: z.ZodString;
    summary: z.ZodString;
    body: z.ZodString;
    imageUrl: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    category: z.ZodDefault<z.ZodString>;
    pinned: z.ZodDefault<z.ZodBoolean>;
    teamId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    matchdayId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    publishedAt: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    slug: string;
    title: string;
    summary: string;
    body: string;
    category: string;
    pinned: boolean;
    teamId?: string | null | undefined;
    matchdayId?: string | null | undefined;
    imageUrl?: string | null | undefined;
    publishedAt?: string | null | undefined;
}, {
    slug: string;
    title: string;
    summary: string;
    body: string;
    teamId?: string | null | undefined;
    matchdayId?: string | null | undefined;
    imageUrl?: string | null | undefined;
    category?: string | undefined;
    pinned?: boolean | undefined;
    publishedAt?: string | null | undefined;
}>;
export declare const BulkSchema: <T extends z.ZodTypeAny>(item: T) => z.ZodObject<{
    items: z.ZodArray<T, "many">;
}, "strip", z.ZodTypeAny, {
    items: T["_output"][];
}, {
    items: T["_input"][];
}>;
export declare const BulkResultSchema: z.ZodObject<{
    items: z.ZodArray<z.ZodObject<{
        fixtureId: z.ZodString;
    } & {
        homeGoals: z.ZodNumber;
        awayGoals: z.ZodNumber;
        playerStats: z.ZodDefault<z.ZodArray<z.ZodObject<{
            playerId: z.ZodString;
            minutes: z.ZodDefault<z.ZodNumber>;
            goals: z.ZodDefault<z.ZodNumber>;
            assists: z.ZodDefault<z.ZodNumber>;
            shots: z.ZodOptional<z.ZodNumber>;
            yellowCards: z.ZodDefault<z.ZodNumber>;
            redCards: z.ZodDefault<z.ZodNumber>;
            cleanSheet: z.ZodDefault<z.ZodBoolean>;
        }, "strip", z.ZodTypeAny, {
            goals: number;
            assists: number;
            playerId: string;
            minutes: number;
            yellowCards: number;
            redCards: number;
            cleanSheet: boolean;
            shots?: number | undefined;
        }, {
            playerId: string;
            goals?: number | undefined;
            assists?: number | undefined;
            shots?: number | undefined;
            minutes?: number | undefined;
            yellowCards?: number | undefined;
            redCards?: number | undefined;
            cleanSheet?: boolean | undefined;
        }>, "many">>;
    }, "strip", z.ZodTypeAny, {
        homeGoals: number;
        awayGoals: number;
        playerStats: {
            goals: number;
            assists: number;
            playerId: string;
            minutes: number;
            yellowCards: number;
            redCards: number;
            cleanSheet: boolean;
            shots?: number | undefined;
        }[];
        fixtureId: string;
    }, {
        homeGoals: number;
        awayGoals: number;
        fixtureId: string;
        playerStats?: {
            playerId: string;
            goals?: number | undefined;
            assists?: number | undefined;
            shots?: number | undefined;
            minutes?: number | undefined;
            yellowCards?: number | undefined;
            redCards?: number | undefined;
            cleanSheet?: boolean | undefined;
        }[] | undefined;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    items: {
        homeGoals: number;
        awayGoals: number;
        playerStats: {
            goals: number;
            assists: number;
            playerId: string;
            minutes: number;
            yellowCards: number;
            redCards: number;
            cleanSheet: boolean;
            shots?: number | undefined;
        }[];
        fixtureId: string;
    }[];
}, {
    items: {
        homeGoals: number;
        awayGoals: number;
        fixtureId: string;
        playerStats?: {
            playerId: string;
            goals?: number | undefined;
            assists?: number | undefined;
            shots?: number | undefined;
            minutes?: number | undefined;
            yellowCards?: number | undefined;
            redCards?: number | undefined;
            cleanSheet?: boolean | undefined;
        }[] | undefined;
    }[];
}>;
export declare const FullSnapshotSchema: z.ZodObject<{
    version: z.ZodNumber;
    createdAt: z.ZodOptional<z.ZodString>;
    teams: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    players: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    matchdays: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    fixtures: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    player_match_stats: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    computed_odds: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    odds_config: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    accounts: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    bets: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    bet_slips: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    bet_slip_legs: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    balance_ledger: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    odds_movements: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    news_posts: z.ZodDefault<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
}, "strip", z.ZodTypeAny, {
    version: number;
    teams: Record<string, unknown>[];
    players: Record<string, unknown>[];
    matchdays: Record<string, unknown>[];
    fixtures: Record<string, unknown>[];
    player_match_stats: Record<string, unknown>[];
    computed_odds: Record<string, unknown>[];
    odds_config: Record<string, unknown>[];
    accounts: Record<string, unknown>[];
    bets: Record<string, unknown>[];
    bet_slips: Record<string, unknown>[];
    bet_slip_legs: Record<string, unknown>[];
    balance_ledger: Record<string, unknown>[];
    odds_movements: Record<string, unknown>[];
    news_posts: Record<string, unknown>[];
    createdAt?: string | undefined;
}, {
    version: number;
    createdAt?: string | undefined;
    teams?: Record<string, unknown>[] | undefined;
    players?: Record<string, unknown>[] | undefined;
    matchdays?: Record<string, unknown>[] | undefined;
    fixtures?: Record<string, unknown>[] | undefined;
    player_match_stats?: Record<string, unknown>[] | undefined;
    computed_odds?: Record<string, unknown>[] | undefined;
    odds_config?: Record<string, unknown>[] | undefined;
    accounts?: Record<string, unknown>[] | undefined;
    bets?: Record<string, unknown>[] | undefined;
    bet_slips?: Record<string, unknown>[] | undefined;
    bet_slip_legs?: Record<string, unknown>[] | undefined;
    balance_ledger?: Record<string, unknown>[] | undefined;
    odds_movements?: Record<string, unknown>[] | undefined;
    news_posts?: Record<string, unknown>[] | undefined;
}>;
export declare const LegacyExportSchema: z.ZodObject<{
    teams: z.ZodOptional<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    players: z.ZodOptional<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    matches: z.ZodOptional<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    bets: z.ZodOptional<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
    profiles: z.ZodOptional<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>, "many">>;
}, "strip", z.ZodTypeAny, {
    teams?: Record<string, unknown>[] | undefined;
    players?: Record<string, unknown>[] | undefined;
    bets?: Record<string, unknown>[] | undefined;
    matches?: Record<string, unknown>[] | undefined;
    profiles?: Record<string, unknown>[] | undefined;
}, {
    teams?: Record<string, unknown>[] | undefined;
    players?: Record<string, unknown>[] | undefined;
    bets?: Record<string, unknown>[] | undefined;
    matches?: Record<string, unknown>[] | undefined;
    profiles?: Record<string, unknown>[] | undefined;
}>;
