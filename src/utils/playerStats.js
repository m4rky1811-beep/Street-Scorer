import { playersDB, matchesDB, getScopeEpoch } from './db';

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
        const completedMatches = allMatches.filter(m => m.status === 'COMPLETED');

        for (const playerId of playerIds) {
            if (getScopeEpoch() !== runEpoch) return;
            const player = await playersDB.getById(playerId);
            if (!player || getScopeEpoch() !== runEpoch) continue;

            const careerStats = {
                batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
                bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
            };

            completedMatches.forEach(match => {
                match.innings.forEach(inn => {
                    // Batting
                    const batStat = inn.battingStats.find(s => s.id === playerId);
                    if (batStat && (batStat.balls > 0 || batStat.dismissed)) {
                        careerStats.batting.innings += 1;
                        careerStats.batting.runs += batStat.runs;
                        careerStats.batting.balls += batStat.balls;
                        careerStats.batting.fours += batStat.fours;
                        careerStats.batting.sixes += batStat.sixes;
                        if (!batStat.dismissed) careerStats.batting.notOuts += 1;
                    }

                    // Bowling
                    const bowlStat = inn.bowlingStats.find(s => s.id === playerId);
                    if (bowlStat && bowlStat.totalBalls > 0) {
                        careerStats.bowling.innings += 1;
                        careerStats.bowling.wickets += bowlStat.wickets;
                        careerStats.bowling.runsConceded += bowlStat.runs;
                        careerStats.bowling.ballsBowled += bowlStat.totalBalls;
                        careerStats.bowling.maidens += bowlStat.maidens;
                    }
                });
            });

            if (getScopeEpoch() !== runEpoch) return;
            await playersDB.save({
                ...player,
                stats: careerStats,
                badges: calculateBadges(careerStats, player.badges || [])
            });
        }
    } catch (err) {
        console.error("Failed to recompute career stats:", err);
    }
};

/**
 * Helper to get all player IDs involved in a match.
 */
export const getMatchPlayerIds = (match) => {
    const ids = new Set();
    match.innings.forEach(inn => {
        inn.battingStats.forEach(s => ids.add(s.id));
        inn.bowlingStats.forEach(s => ids.add(s.id));
    });
    return Array.from(ids);
};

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
