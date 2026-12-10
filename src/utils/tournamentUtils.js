import { calculateMVPScore } from './mvpCalculator';

/**
 * Generates Round Robin fixtures for a given set of teams.
 * Each team plays every other team once.
 * @param {Array} teams Array of team objects {id, name}
 * @param {string} stage Optional stage name (e.g., 'GROUP_STAGE')
 * @param {string} groupName Optional group name (e.g., 'Group A')
 * @returns {Array} Array of fixture objects
 */
export const generateRoundRobinFixtures = (teams, stage = 'LEAGUE', groupName = null) => {
    const fixtures = [];
    const teamIds = teams.map(t => t.id);
    let fixtureId = 1;

    for (let i = 0; i < teamIds.length; i++) {
        for (let j = i + 1; j < teamIds.length; j++) {
            const id = `fixture-${Date.now()}-${groupName ? groupName.replace(/\s+/g, '') : ''}-${fixtureId++}-${Math.floor(Math.random() * 1000)}`;
            fixtures.push({
                id: id,
                team1Id: teamIds[i],
                team2Id: teamIds[j],
                status: 'SCHEDULED',
                matchId: null,
                stage,
                groupName
            });
        }
    }
    return fixtures;
};

/**
 * Splits a list of teams into multiple groups.
 * @param {Array} teams Array of team objects
 * @param {number} numGroups Number of groups to create
 * @returns {Array} Array of group objects {name, teams}
 */
export const splitTeamsIntoGroups = (teams, numGroups) => {
    const groups = [];
    for (let i = 0; i < numGroups; i++) {
        groups.push({
            name: `Group ${String.fromCharCode(65 + i)}`, // A, B, C...
            teams: []
        });
    }

    // Distribute teams into groups
    teams.forEach((team, index) => {
        groups[index % numGroups].teams.push(team);
    });

    return groups;
};

/**
 * Generates Knockout fixtures (QF, SF, Final) based on group standings or tournament size.
 * @param {Object} standings Object where keys are group names and values are sorted arrays of standings
 * @param {string} format 'LEAGUE' or 'GROUPS_KNOCKOUT'
 * @returns {Array} Array of knockout fixtures
 */
export const generateKnockoutFixtures = (standings, format = 'GROUPS_KNOCKOUT', targetStage = 'SEMI_FINAL') => {
    const groupNames = Object.keys(standings);
    const knockouts = [];
    const timestamp = Date.now();

    if (format === 'GROUPS_KNOCKOUT' && groupNames.length === 2 && targetStage === 'SEMI_FINAL') {
        // Standard: Top 2 from 2 groups -> Semi Finals
        // SF1: A1 vs B2, SF2: B1 vs A2
        const a1 = standings[groupNames[0]]?.[0];
        const a2 = standings[groupNames[0]]?.[1];
        const b1 = standings[groupNames[1]]?.[0];
        const b2 = standings[groupNames[1]]?.[1];

        if (a1 && b2) {
            knockouts.push({
                id: `sf1-${timestamp}`,
                team1Id: a1.id,
                team2Id: b2.id,
                status: 'SCHEDULED',
                matchId: null,
                stage: 'SEMI_FINAL',
                label: `Semi Final 1 (${groupNames[0]} 1st vs ${groupNames[1]} 2nd)`
            });
        }

        if (b1 && a2) {
            knockouts.push({
                id: `sf2-${timestamp}`,
                team1Id: b1.id,
                team2Id: a2.id,
                status: 'SCHEDULED',
                matchId: null,
                stage: 'SEMI_FINAL',
                label: `Semi Final 2 (${groupNames[1]} 1st vs ${groupNames[0]} 2nd)`
            });
        }
    } else if (format === 'GROUPS_KNOCKOUT' && groupNames.length === 4 && targetStage === 'QUARTER_FINAL') {
        // Quarter Finals: A1 vs B2, B1 vs A2, C1 vs D2, D1 vs C2
        const groups = groupNames.map(name => standings[name]);
        const pairs = [[0, 1], [1, 0], [2, 3], [3, 2]];

        pairs.forEach(([g1Idx, g2Idx], i) => {
            const team1 = groups[g1Idx]?.[0];
            const team2 = groups[g2Idx]?.[1];
            if (team1 && team2) {
                knockouts.push({
                    id: `qf${i + 1}-${timestamp}`,
                    team1Id: team1.id,
                    team2Id: team2.id,
                    status: 'SCHEDULED',
                    matchId: null,
                    stage: 'QUARTER_FINAL',
                    label: `Quarter Final ${i + 1} (${groupNames[g1Idx]} 1st vs ${groupNames[g2Idx]} 2nd)`
                });
            }
        });
    } else if (format === 'LEAGUE' || format === 'ROUND_ROBIN') {
        const teams = standings['Standings'] || standings['League'] || [];

        if (targetStage === 'SEMI_FINAL') {
            // User Request: 1st vs 3rd, 2nd vs 4th
            const t1 = teams[0];
            const t2 = teams[1];
            const t3 = teams[2];
            const t4 = teams[3];

            if (t1 && t3) {
                knockouts.push({
                    id: `sf1-${timestamp}`,
                    team1Id: t1.id,
                    team2Id: t3.id,
                    status: 'SCHEDULED',
                    matchId: null,
                    stage: 'SEMI_FINAL',
                    label: 'Semi Final 1 (1st vs 3rd)'
                });
            }
            if (t2 && t4) {
                knockouts.push({
                    id: `sf2-${timestamp}`,
                    team1Id: t2.id,
                    team2Id: t4.id,
                    status: 'SCHEDULED',
                    matchId: null,
                    stage: 'SEMI_FINAL',
                    label: 'Semi Final 2 (2nd vs 4th)'
                });
            }
        } else if (targetStage === 'QUARTER_FINAL') {
            // Standard: 1v8, 2v7, 3v6, 4v5
            const pairs = [[0, 7], [1, 6], [2, 5], [3, 4]];
            pairs.forEach(([idx1, idx2], i) => {
                const team1 = teams[idx1];
                const team2 = teams[idx2];
                if (team1 && team2) {
                    knockouts.push({
                        id: `qf${i + 1}-${timestamp}`,
                        team1Id: team1.id,
                        team2Id: team2.id,
                        status: 'SCHEDULED',
                        matchId: null,
                        stage: 'QUARTER_FINAL',
                        label: `Quarter Final ${i + 1} (${idx1 + 1}st vs ${idx2 + 1}th)`
                    });
                }
            });
        }
    }

    return knockouts;
};

/**
 * Organizes fixtures into a hierarchical structure for bracket visualization.
 * @param {Array} fixtures All fixtures for the tournament
 * @param {Array} matches All matches for the tournament
 * @returns {Object} Bracket structure with rounds
 */
export const buildBracketData = (fixtures, matches) => {
    if (!fixtures || !Array.isArray(fixtures)) return {};

    const knockoutStages = ['ROUND_OF_16', 'QUARTER_FINAL', 'SEMI_FINAL', 'FINAL', 'QUALIFIER', 'ELIMINATOR'];
    const rounds = {
        ROUND_OF_16: { name: 'Round of 16', matches: [] },
        QUARTER_FINAL: { name: 'Quarter Finals', matches: [] },
        SEMI_FINAL: { name: 'Semi Finals', matches: [] },
        FINAL: { name: 'Final', matches: [] },
        QUALIFIER: { name: 'Qualifier', matches: [] },
        ELIMINATOR: { name: 'Eliminator', matches: [] }
    };

    knockoutStages.forEach(stage => {
        const stageFixtures = fixtures.filter(f => f?.stage === stage);
        stageFixtures.forEach(fix => {
            if (!fix) return;
            const match = Array.isArray(matches) ? matches.find(m => m && m.fixtureId === fix.id) : null;
            if (rounds[stage]) {
                rounds[stage].matches.push({
                    fixture: fix,
                    match: match || null
                });
            }
        });
    });

    // Only return rounds that have matches
    return Object.fromEntries(
        Object.entries(rounds).filter(([, data]) => data.matches.length > 0)
    );
};

/**
 * Formats balls into cricket overs notation (e.g., 8 balls = 1.2 overs)
 * @param {number} balls 
 * @returns {string}
 */
export const formatOvers = (balls) => {
    return `${Math.floor(balls / 6)}.${balls % 6}`;
};

/**
 * Converts balls to decimal overs for NRR calculation
 * @param {number} balls 
 * @returns {number}
 */
export const ballsToDecimalOvers = (balls) => {
    return Math.floor(balls / 6) + (balls % 6) / 6;
};

/**
 * Calculates the advanced points table for a tournament.
 * @param {Array} matches Array of match objects belonging to the tournament
 * @param {Array} teams Array of team objects participating in the tournament
 * @returns {Array} Array of standings objects sorted by points, NRR, and wins
 */
export const calculatePointsTable = (matches, teams) => {
    const standings = teams.reduce((acc, team) => {
        acc[team.id] = {
            id: team.id,
            name: team.name,
            played: 0,
            won: 0,
            lost: 0,
            tied: 0,
            noResult: 0,
            points: 0,
            runsScored: 0,
            ballsFaced: 0,
            runsConceded: 0,
            ballsBowled: 0,
            nrr: 0,
            form: [] // Array of results like 'W', 'L', 'T', 'NR'
        };
        return acc;
    }, {});

    // Sort matches by date to ensure form is chronological
    const sortedMatches = [...matches].sort((a, b) => a.date - b.date);

    sortedMatches.forEach(match => {
        if (match.status !== 'COMPLETED') return;

        const teamAId = match.teamA?.[0]?.id || match.teamA?.id;
        const teamBId = match.teamB?.[0]?.id || match.teamB?.id;
        let winnerId = match.winnerId;

        if (!teamAId || !teamBId) {
            console.warn("[TournamentUtils] Match missing team info, skipping:", match.id);
            return;
        }

        // Fallback for missing winnerId in older matches
        if (!winnerId && match.status === 'COMPLETED' && match.innings && match.innings.length >= 2) {
            const innings1 = match.innings[0];
            const innings2 = match.innings[1];
            if (innings1 && innings2) {
                const target = (innings1.totalRuns || 0) + 1;

                if (innings2.totalRuns >= target) {
                    winnerId = innings2.battingTeamId;
                } else if (match.isFirstInningsComplete && (innings2.totalRuns < target - 1)) {
                    winnerId = innings1.battingTeamId;
                } else if (innings2.totalRuns === target - 1) {
                    winnerId = 'TIE';
                }
            }
        }

        if (!standings[teamAId] || !standings[teamBId]) return;

        standings[teamAId].played += 1;
        standings[teamBId].played += 1;

        if (winnerId === 'TIE') {
            standings[teamAId].tied += 1;
            standings[teamBId].tied += 1;
            standings[teamAId].points += 1;
            standings[teamBId].points += 1;
            standings[teamAId].form.push('T');
            standings[teamBId].form.push('T');
        } else if (winnerId === 'NO_RESULT') {
            standings[teamAId].noResult += 1;
            standings[teamBId].noResult += 1;
            standings[teamAId].points += 1;
            standings[teamBId].points += 1;
            standings[teamAId].form.push('NR');
            standings[teamBId].form.push('NR');
        } else if (winnerId === teamAId) {
            standings[teamAId].won += 1;
            standings[teamAId].points += 2;
            standings[teamBId].lost += 1;
            standings[teamAId].form.push('W');
            standings[teamBId].form.push('L');
        } else if (winnerId === teamBId) {
            standings[teamBId].won += 1;
            standings[teamBId].points += 2;
            standings[teamAId].lost += 1;
            standings[teamBId].form.push('W');
            standings[teamAId].form.push('L');
        }

        // Keep only last 5 matches for form
        if (standings[teamAId].form.length > 5) standings[teamAId].form.shift();
        if (standings[teamBId].form.length > 5) standings[teamBId].form.shift();

        // NRR Calculation - Only for "Completed" matches (not abandoned/no result)
        // Note: Standard NRR rules: if a team is all out, use full quota of overs.
        if (winnerId !== 'NO_RESULT' && match.innings && match.innings.length >= 2) {
            const innings1 = match.innings[0];
            const innings2 = match.innings[1];
            if (!innings1 || !innings2) return;

            const oversLimit = Number(match.oversPerInnings) || 20;
            const totalBallsLimit = oversLimit * 6;

            // Balls Faced (with All Out rule)
            const teamAPlayersCount = (match.teamA?.players?.length || 11);
            const teamBPlayersCount = (match.teamB?.players?.length || 11);
            const inn1PlayersCount = innings1.battingTeamId === match.teamA?.id ? teamAPlayersCount : teamBPlayersCount;
            const inn2PlayersCount = innings2.battingTeamId === match.teamA?.id ? teamAPlayersCount : teamBPlayersCount;

            const aFaced = (innings1.totalWickets >= inn1PlayersCount - 1) ? totalBallsLimit : innings1.totalBalls;
            const bFaced = (innings2.totalWickets >= inn2PlayersCount - 1) ? totalBallsLimit : innings2.totalBalls;

            if (standings[innings1.battingTeamId]) {
                standings[innings1.battingTeamId].runsScored += (innings1.totalRuns || 0);
                standings[innings1.battingTeamId].ballsFaced += (aFaced || 0);
            }
            if (standings[innings2.battingTeamId]) {
                standings[innings2.battingTeamId].runsScored += (innings2.totalRuns || 0);
                standings[innings2.battingTeamId].ballsFaced += (bFaced || 0);
            }

            // Runs Conceded & Balls Bowled
            if (standings[innings1.bowlingTeamId]) {
                standings[innings1.bowlingTeamId].runsConceded += (innings1.totalRuns || 0);
                standings[innings1.bowlingTeamId].ballsBowled += (aFaced || 0);
            }
            if (standings[innings2.bowlingTeamId]) {
                standings[innings2.bowlingTeamId].runsConceded += (innings2.totalRuns || 0);
                standings[innings2.bowlingTeamId].ballsBowled += (bFaced || 0);
            }
        }
    });

    // Calculate final NRR for each team
    Object.values(standings).forEach(team => {
        const oversFaced = ballsToDecimalOvers(team.ballsFaced);
        const oversBowled = ballsToDecimalOvers(team.ballsBowled);

        const runsScoredRate = oversFaced > 0 ? team.runsScored / oversFaced : 0;
        const runsConcededRate = oversBowled > 0 ? team.runsConceded / oversBowled : 0;

        team.nrr = runsScoredRate - runsConcededRate;
    });

    // Ranking Rules: Points > NRR > Wins > Alphabetical fallback
    return Object.values(standings).sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.nrr !== a.nrr) return b.nrr - a.nrr;
        if (b.won !== a.won) return b.won - a.won;
        return a.name.localeCompare(b.name);
    });
};

/**
 * Aggregates player statistics for tournament leaderboards.
 * @param {Array} matches Array of tournament matches
 * @param {Array} teams Array of tournament teams
 * @returns {Object} { topScorers, topWicketTakers, mvp }
 */
export const calculateTournamentLeaderboards = (matches, teams, playerMap = {}) => {
    const playerStats = {};
    const safeTeams = Array.isArray(teams) ? teams : [];
    const safeMatches = Array.isArray(matches) ? matches : [];
    const safePlayerMap = playerMap || {};
    const teamById = safeTeams.reduce((acc, t) => {
        if (t?.id) acc[t.id] = t;
        return acc;
    }, {});

    const ensurePlayerStat = (playerId, fallbackName = 'Unknown', fallbackTeamName = '') => {
        if (!playerId) return null;

        const mapped = safePlayerMap[playerId];
        const resolvedName = mapped?.name || fallbackName || 'Unknown';
        if (!playerStats[playerId]) {
            playerStats[playerId] = {
                id: playerId,
                name: resolvedName,
                teamName: fallbackTeamName || '',
                runs: 0,
                wickets: 0,
                matches: 0,
                catches: 0,
                stumpings: 0,
                runOuts: 0,
                fieldingPoints: 0,
                ballsFaced: 0,
                runsConceded: 0,
                ballsBowled: 0,
                mvpStats: {
                    runs: 0,
                    wickets: 0,
                    ballsFaced: 0,
                    runsConceded: 0,
                    ballsBowled: 0,
                    catches: 0,
                    stumpings: 0,
                    runOuts: 0
                }
            };
        } else {
            // Prefer latest player registry name whenever available.
            if (mapped?.name && playerStats[playerId].name !== mapped.name) {
                playerStats[playerId].name = mapped.name;
            } else if ((!playerStats[playerId].name || playerStats[playerId].name === 'Unknown') && fallbackName) {
                playerStats[playerId].name = fallbackName;
            }

            if (!playerStats[playerId].teamName && fallbackTeamName) {
                playerStats[playerId].teamName = fallbackTeamName;
            }
        }
        return playerStats[playerId];
    };

    // Initialize all players from all teams
    safeTeams.forEach(team => {
        if (!team || !team.players) return;
        team.players.forEach(pRef => {
            if (!pRef) return;
            const pId = typeof pRef === 'string' ? pRef : pRef.id;
            const pName = typeof pRef === 'object' ? pRef.name : undefined;
            ensurePlayerStat(pId, pName || 'Unknown', team.name);
        });
    });

    const includeLive = playerMap?.includeLive === true;
    const relevantMatches = safeMatches.filter(m =>
        m && (m.status === 'COMPLETED' || (includeLive && m.status === 'LIVE'))
    );

    relevantMatches.forEach(match => {
        // Track which players participated in this match
        const playersInMatch = new Set();
        const isCompletedMatch = match.status === 'COMPLETED';

        (match?.innings || []).forEach(innings => {
            if (!innings) return;
            const battingTeamName = teamById[innings.battingTeamId]?.name || '';
            const bowlingTeamName = teamById[innings.bowlingTeamId]?.name || '';

            // Batting Stats
            (innings.battingStats || []).forEach(stat => {
                if (!stat?.id) return;

                if (stat.runs > 0 || stat.balls > 0 || stat.dismissed) {
                    playersInMatch.add(stat.id);
                    const p = ensurePlayerStat(stat.id, stat.name || 'Unknown', battingTeamName);
                    if (!p) return;
                    p.runs += (stat.runs || 0);
                    p.ballsFaced += (stat.balls || 0);
                }
            });

            // Bowling Stats
            (innings.bowlingStats || []).forEach(stat => {
                if (!stat?.id) return;

                // Accept both legacy `totalBalls` and existing `overs` shape.
                const hasBowled = (stat.totalBalls > 0) || (stat.overs > 0) || (stat.runs > 0) || (stat.wickets > 0);
                if (hasBowled) {
                    playersInMatch.add(stat.id);
                    const p = ensurePlayerStat(stat.id, stat.name || 'Unknown', bowlingTeamName);
                    if (!p) return;
                    p.wickets += (stat.wickets || 0);
                    p.runsConceded += (stat.runs || 0);
                    p.ballsBowled += (stat.totalBalls || 0);
                }
            });

            // Fielding credits are recorded with the wicket ball. Run outs can
            // credit both the primary fielder and an assisting fielder.
            (innings.balls || []).forEach(ball => {
                const wicketType = String(ball?.wicketType || '').toUpperCase();
                const credits = [];
                if (wicketType === 'CAUGHT' && ball.fielderId) credits.push({ id: ball.fielderId, type: 'catches', points: 2 });
                if (wicketType === 'STUMPED' && ball.fielderId) credits.push({ id: ball.fielderId, type: 'stumpings', points: 3 });
                if (wicketType === 'RUN_OUT' && ball.fielderId) credits.push({ id: ball.fielderId, type: 'runOuts', points: 2 });
                if (wicketType === 'RUN_OUT' && ball.assistId) credits.push({ id: ball.assistId, type: 'runOuts', points: 2 });

                credits.forEach(({ id, type, points }) => {
                    const fielder = ensurePlayerStat(id, 'Unknown', bowlingTeamName);
                    if (!fielder) return;
                    fielder[type] += 1;
                    fielder.fieldingPoints += points;
                    playersInMatch.add(id);
                    if (isCompletedMatch) fielder.mvpStats[type] += 1;
                });
            });
        });

        if (isCompletedMatch) {
            (match?.innings || []).forEach(innings => {
                if (!innings) return;
                
                // Batting stats for MVP
                (innings.battingStats || []).forEach(stat => {
                    if (!stat?.id) return;
                    const p = playerStats[stat.id];
                    if (!p) return;
                    p.mvpStats.runs += (stat.runs || 0);
                    p.mvpStats.ballsFaced += (stat.balls || 0);
                });

                // Bowling stats for MVP
                (innings.bowlingStats || []).forEach(stat => {
                    if (!stat?.id) return;
                    const p = playerStats[stat.id];
                    if (!p) return;
                    p.mvpStats.wickets += (stat.wickets || 0);
                    p.mvpStats.runsConceded += (stat.runs || 0);
                    p.mvpStats.ballsBowled += (stat.totalBalls || 0);
                });

                // Fielding contributions are collected from each wicket ball above.
            });
        }

        playersInMatch.forEach(playerId => {
            const p = playerStats[playerId];
            if (!p) return;
            p.matches += 1;
        });
    });

    const statsArray = Object.values(playerStats);

    const topScorers = [...statsArray]
        .filter(p => p.runs > 0)
        .sort((a, b) => b.runs - a.runs || a.matches - b.matches)
        .slice(0, 10);

    const topWicketTakers = [...statsArray]
        .filter(p => p.wickets > 0)
        .sort((a, b) => b.wickets - a.wickets || a.matches - b.matches)
        .slice(0, 10);

    const mvp = [...statsArray]
        .map(p => ({
            ...p,
            mvpScore: calculateMVPScore({
                runsScored: p.mvpStats.runs,
                ballsFaced: p.mvpStats.ballsFaced,
                wicketsTaken: p.mvpStats.wickets,
                runsConceded: p.mvpStats.runsConceded,
                ballsBowled: p.mvpStats.ballsBowled,
                catches: p.mvpStats.catches,
                stumpings: p.mvpStats.stumpings
            })
        }))
        .filter(p => p.mvpScore > 0)
        .sort((a, b) => b.mvpScore - a.mvpScore)
        .slice(0, 10);

    const fielders = [...statsArray]
        .filter(p => p.fieldingPoints > 0)
        .sort((a, b) => b.fieldingPoints - a.fieldingPoints || (b.catches + b.stumpings + b.runOuts) - (a.catches + a.stumpings + a.runOuts) || a.name.localeCompare(b.name))
        .slice(0, 10);

    return { topScorers, topWicketTakers, mvp, fielders };
};

const compareAwardScores = (a, b) => {
    if ((b.mvpScore || 0) !== (a.mvpScore || 0)) return (b.mvpScore || 0) - (a.mvpScore || 0);
    if ((b.wickets || 0) !== (a.wickets || 0)) return (b.wickets || 0) - (a.wickets || 0);
    if ((b.runs || 0) !== (a.runs || 0)) return (b.runs || 0) - (a.runs || 0);
    if ((a.ballsFaced || 0) !== (b.ballsFaced || 0)) return (a.ballsFaced || 0) - (b.ballsFaced || 0);
    return (a.name || '').localeCompare(b.name || '');
};

export const calculateMatchAward = (match) => {
    if (!match?.innings?.length) return null;

    const teamNameById = {
        [match.teamA?.id]: match.teamA?.name || '',
        [match.teamB?.id]: match.teamB?.name || ''
    };
    const playerStats = {};

    const ensurePlayerStat = (playerId, fallbackName = 'Unknown', teamName = '') => {
        if (!playerId) return null;
        if (!playerStats[playerId]) {
            playerStats[playerId] = {
                id: playerId,
                name: fallbackName || 'Unknown',
                teamName: teamName || '',
                runs: 0,
                wickets: 0,
                ballsFaced: 0,
                runsConceded: 0,
                ballsBowled: 0,
                catches: 0,
                stumpings: 0,
                mvpScore: 0
            };
        } else {
            if ((!playerStats[playerId].name || playerStats[playerId].name === 'Unknown') && fallbackName) {
                playerStats[playerId].name = fallbackName;
            }
            if (!playerStats[playerId].teamName && teamName) {
                playerStats[playerId].teamName = teamName;
            }
        }
        return playerStats[playerId];
    };

    (match.innings || []).forEach(innings => {
        const battingTeamName = teamNameById[innings?.battingTeamId] || '';
        const bowlingTeamName = teamNameById[innings?.bowlingTeamId] || '';

        (innings?.battingStats || []).forEach(stat => {
            if (!stat?.id) return;
            const player = ensurePlayerStat(stat.id, stat.name || 'Unknown', battingTeamName);
            if (!player) return;
            player.runs += stat.runs || 0;
            player.ballsFaced += stat.balls || 0;
        });

        (innings?.bowlingStats || []).forEach(stat => {
            if (!stat?.id) return;
            const player = ensurePlayerStat(stat.id, stat.name || 'Unknown', bowlingTeamName);
            if (!player) return;
            player.wickets += stat.wickets || 0;
            player.runsConceded += stat.runs || 0;
            player.ballsBowled += stat.totalBalls || 0;
        });
    });

    const rankedPlayers = Object.values(playerStats)
        .map(player => ({
            ...player,
            mvpScore: calculateMVPScore({
                runsScored: player.runs,
                ballsFaced: player.ballsFaced,
                wicketsTaken: player.wickets,
                runsConceded: player.runsConceded,
                ballsBowled: player.ballsBowled,
                catches: player.catches,
                stumpings: player.stumpings
            })
        }))
        .filter(player => player.mvpScore > 0)
        .sort(compareAwardScores);

    return rankedPlayers[0] || null;
};
