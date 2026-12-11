import { playersDB, matchesDB, getScopeEpoch } from './db';
import { extractMatchParticipantIds } from './syncService';

/**
 * Returns true only for completed official tournament matches.
 * Quick / independent matches (without tournamentId) remain in history
 * but do not contribute to career statistics.
 */
export const isCareerEligibleMatch = (match) => (
    match?.status === 'COMPLETED' &&
    Boolean(match?.tournamentId) &&
    Array.isArray(match?.innings)
);

/**
 * Pure helper to compute career stats and badges for a player from a list of matches.
 */
export const computeCareerStatsFromMatches = (matches, playerId, existingBadges = []) => {
    const careerStats = {
        matches: 0,
        batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
        bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
    };

    if (!playerId || !Array.isArray(matches)) {
        return { stats: careerStats, badges: Array.from(new Set(existingBadges)) };
    }

    const eligibleMatches = matches.filter(isCareerEligibleMatch);

    eligibleMatches.forEach(match => {
        if (extractMatchParticipantIds(match).includes(playerId)) {
            careerStats.matches += 1;
        }
        (match.innings || []).forEach(inn => {
            // Batting
            const batStat = (inn?.battingStats || []).find(s => s?.id === playerId);
            if (batStat && (Number(batStat.balls) > 0 || batStat.dismissed)) {
                careerStats.batting.innings += 1;
                careerStats.batting.runs += Number(batStat.runs) || 0;
                careerStats.batting.balls += Number(batStat.balls) || 0;
                careerStats.batting.fours += Number(batStat.fours) || 0;
                careerStats.batting.sixes += Number(batStat.sixes) || 0;
                if (!batStat.dismissed) careerStats.batting.notOuts += 1;
            }

            // Bowling
            const bowlStat = (inn?.bowlingStats || []).find(s => s?.id === playerId);
            const resolvedBalls = bowlStat
                ? (typeof bowlStat.totalBalls === 'number' && !Number.isNaN(bowlStat.totalBalls)
                    ? bowlStat.totalBalls
                    : (() => {
                        const overs = Number(bowlStat.overs) || 0;
                        if (overs <= 0) return 0;
                        const completed = Math.floor(overs);
                        return Math.max(0, completed * 6 + Math.round((overs - completed) * 10));
                    })())
                : 0;
            if (bowlStat && resolvedBalls > 0) {
                careerStats.bowling.innings += 1;
                careerStats.bowling.wickets += Number(bowlStat.wickets) || 0;
                careerStats.bowling.runsConceded += Number(bowlStat.runs) || 0;
                careerStats.bowling.ballsBowled += resolvedBalls;
                careerStats.bowling.maidens += Number(bowlStat.maidens) || 0;
            }
        });
    });

    return {
        stats: careerStats,
        badges: calculateBadges(careerStats, existingBadges)
    };
};

/**
 * Recomputes career stats for a list of players by scanning match history.
 * This ensures accuracy after match edits or deletions.
 * @param {string[]} playerIds - Array of player IDs to recompute.
 * @param {number|null} [expectedEpoch=null] - Optional DB scope epoch guard.
 */
export const recomputePlayersCareerStats = async (playerIds, expectedEpoch = null) => {
    if (!playerIds || playerIds.length === 0) return;
    const runEpoch = expectedEpoch ?? getScopeEpoch();

    try {
        if (getScopeEpoch() !== runEpoch) return;
        const allMatches = await matchesDB.getAll();
        if (getScopeEpoch() !== runEpoch) return;

        for (const playerId of playerIds) {
            if (getScopeEpoch() !== runEpoch) return;
            const player = await playersDB.getById(playerId);
            if (!player || getScopeEpoch() !== runEpoch) continue;

            const { stats: careerStats, badges } = computeCareerStatsFromMatches(
                allMatches,
                playerId,
                player.badges || []
            );

            if (getScopeEpoch() !== runEpoch) return;
            await playersDB.save({
                ...player,
                stats: careerStats,
                badges
            });
        }
    } catch (err) {
        console.error("Failed to recompute career stats:", err);
    }
};

/**
 * Helper to get all unique canonical player IDs who participated in a match.
 */
export const getMatchPlayerIds = (match) => extractMatchParticipantIds(match);

export const playerParticipatedInMatch = (match, playerId) => {
    if (!match || !playerId) return false;
    return (match.innings || []).some(innings => {
        const batted = (innings.battingStats || []).some(stat =>
            stat.id === playerId && (Number(stat.balls) > 0 || Number(stat.runs) > 0 || stat.dismissed)
        ) || innings.strikerId === playerId || innings.nonStrikerId === playerId;
        const bowled = (innings.bowlingStats || []).some(stat =>
            stat.id === playerId && (Number(stat.overs) > 0 || Number(stat.totalBalls) > 0 || Number(stat.wickets) > 0)
        ) || innings.currentBowlerId === playerId;
        const fielded = (innings.balls || []).some(ball =>
            ball.strikerId === playerId || ball.bowlerId === playerId ||
            ball.fielderId === playerId || ball.assistId === playerId
        );
        return batted || bowled || fielded;
    });
};

const calculateBadges = (stats, existingBadges) => {
    const badgeSet = new Set(existingBadges);
    const { batting, bowling } = stats;

    // --- Batting Badges ---
    const inningsNeeded = 5;
    const ballsNeeded = 50;

    const avg = batting.runs / Math.max(1, batting.innings - batting.notOuts);
    const sr = (batting.runs / Math.max(1, batting.balls)) * 100;

    // THE WALL: Solid average with minimum 5 innings played
    if (batting.innings >= inningsNeeded && avg > 40) {
        badgeSet.add('The Wall');
    }

    // DESTROYER: Explosive strike rate with minimum 50 balls faced
    if (batting.balls >= ballsNeeded && sr > 180) {
        badgeSet.add('Destroyer');
    }

    // --- Bowling Badges ---
    const oversNeeded = 10;
    const ballsBowled = bowling.ballsBowled;
    const econ = (bowling.runsConceded / Math.max(1, ballsBowled)) * 6;

    // PRECISION BOWLER: Low economy rate with minimum 10 overs bowled
    if (ballsBowled >= (oversNeeded * 6) && econ < 7.0) {
        badgeSet.add('Precision Bowler');
    }

    // WICKET MACHINE: High wicket count (min 10 wickets)
    if (bowling.wickets >= 10) {
        badgeSet.add('Wicket Machine');
    }

    return Array.from(badgeSet);
};
