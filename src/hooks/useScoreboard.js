import { useState, useCallback, useRef, useEffect } from 'react';
import { matchesDB, matchHistoryDB } from '../utils/db';

const NON_BOWLER_WICKET_TYPES = new Set(['RUN_OUT', 'OBSTRUCTING_FIELD']);

const getEffectiveLineupSize = (team) => {
    if (!team) return 0;
    if (Array.isArray(team.playingXI) && team.playingXI.length > 0) {
        return Math.min(team.playingXI.length, 11);
    }
    if (Array.isArray(team.selectedXI) && team.selectedXI.length > 0) {
        return Math.min(team.selectedXI.length, 11);
    }
    const rosterLength = Array.isArray(team.players) ? team.players.length : 0;
    return Math.min(rosterLength, 11);
};

const resolveBowlerTotalBalls = (bowler) => {
    if (typeof bowler.totalBalls === 'number' && !Number.isNaN(bowler.totalBalls)) {
        return bowler.totalBalls;
    }
    const legacyOvers = Number(bowler.overs) || 0;
    const wholeOvers = Math.floor(legacyOvers);
    const partialBalls = Math.round((legacyOvers - wholeOvers) * 10);
    return (wholeOvers * 6) + Math.min(5, Math.max(0, partialBalls));
};

export const useScoreboard = (initialMatch, onUpdate) => {
    const [match, setMatch] = useState(initialMatch);
    const [history, setHistory] = useState([]);
    const matchRef = useRef(initialMatch);
    const historyRef = useRef([]);
    const activeMatchId = initialMatch?.id || null;

    useEffect(() => {
        matchRef.current = match;
    }, [match]);

    useEffect(() => {
        historyRef.current = history;
    }, [history]);

    // Hydrate persisted per-match undo history from IndexedDB on mount or match switch
    useEffect(() => {
        let cancelled = false;
        historyRef.current = [];
        setHistory([]);

        if (!activeMatchId) return undefined;

        matchHistoryDB.get(activeMatchId).then((storedSnapshots) => {
            if (cancelled || !Array.isArray(storedSnapshots) || storedSnapshots.length === 0) return;
            const validSnapshots = storedSnapshots.filter((snap) => snap && snap.id === activeMatchId);
            if (validSnapshots.length === 0) return;

            const merged = historyRef.current.length > 0
                ? [...validSnapshots, ...historyRef.current].slice(-50)
                : validSnapshots.slice(-50);
            historyRef.current = merged;
            setHistory(merged);
        }).catch(() => { });

        return () => {
            cancelled = true;
        };
    }, [activeMatchId]);

    const commitMatchUpdate = useCallback((nextMatch, nextHistory = historyRef.current) => {
        const boundedHistory = Array.isArray(nextHistory) ? nextHistory.slice(-50) : [];
        matchRef.current = nextMatch;
        historyRef.current = boundedHistory;
        setMatch(nextMatch);
        setHistory(boundedHistory);
        matchesDB.save(nextMatch);
        if (nextMatch?.id) {
            matchHistoryDB.save(nextMatch.id, boundedHistory);
        }
        if (onUpdate) onUpdate(nextMatch);
    }, [onUpdate]);

    const undoLastBall = useCallback(async () => {
        const currentHistory = historyRef.current;
        if (currentHistory.length === 0) return;
        const previousMatch = currentHistory[currentHistory.length - 1];
        const nextHistory = currentHistory.slice(0, -1);
        commitMatchUpdate(previousMatch, nextHistory);
    }, [commitMatchUpdate]);

    const startSecondInnings = useCallback(async () => {
        // Fetch local + public players to resolve IDs for 2nd innings batting/bowling stats
        const { playersDB } = await import('../utils/db');
        const { fetchPublicPlayersByIds, getPlayerRefId } = await import('../utils/syncService');
        const allPlayersRecords = await playersDB.getAll();
        const pMap = allPlayersRecords.reduce((acc, p) => {
            acc[p.id] = p;
            return acc;
        }, {});

        const allRosterIds = [
            ...(match?.teamA?.players || []),
            ...(match?.teamB?.players || [])
        ].map(getPlayerRefId).filter(Boolean);
        const missingIds = allRosterIds.filter(id => !pMap[id]);
        if (missingIds.length > 0) {
            const publicMap = await fetchPublicPlayersByIds(missingIds).catch(() => ({}));
            Object.assign(pMap, publicMap);
        }

        const prev = matchRef.current;
        if (!prev || prev.currentInningsIndex !== 0 || !prev.isFirstInningsComplete) return;

        const newMatch = JSON.parse(JSON.stringify(prev));
        newMatch.currentInningsIndex = 1;
        newMatch.isFirstInningsComplete = false;

        const firstInnings = newMatch.innings[0];
        const nextBattingTeamId = firstInnings.bowlingTeamId;
        const nextBowlingTeamId = firstInnings.battingTeamId;
        const nextBattingTeam = nextBattingTeamId === newMatch.teamA.id ? newMatch.teamA : newMatch.teamB;
        const nextBowlingTeam = nextBowlingTeamId === newMatch.teamA.id ? newMatch.teamA : newMatch.teamB;

        const resolveStatPlayer = (pRef, team, prevStatsList = []) => {
            const pId = getPlayerRefId(pRef);
            const prevStat = (prevStatsList || []).find(s => s.id === pId);
            const prevName = prevStat?.name && prevStat.name !== 'Unknown' ? prevStat.name : null;
            const refName = typeof pRef === 'object' ? pRef?.name : null;
            const name = pMap[pId]?.name || team?.playerNames?.[pId] || refName || prevName || 'Unknown';
            return { id: pId, name };
        };

        newMatch.innings.push({
            battingTeamId: nextBattingTeamId,
            bowlingTeamId: nextBowlingTeamId,
            totalRuns: 0,
            totalWickets: 0,
            totalBalls: 0,
            balls: [],
            battingStats: nextBattingTeam.players.map(pRef => {
                const p = resolveStatPlayer(pRef, nextBattingTeam, firstInnings.bowlingStats);
                return { id: p.id, name: p.name, runs: 0, balls: 0, fours: 0, sixes: 0, dismissed: false };
            }),
            bowlingStats: nextBowlingTeam.players.map(pRef => {
                const p = resolveStatPlayer(pRef, nextBowlingTeam, firstInnings.battingStats);
                return { id: p.id, name: p.name, overs: 0, totalBalls: 0, maidens: 0, currentOverRuns: 0, runs: 0, wickets: 0 };
            }),
            strikerId: null,
            nonStrikerId: null,
            currentBowlerId: null,
            lastWicketScore: 0,
            ballsAtLastWicket: 0,
            isFreeHit: false
        });

        commitMatchUpdate(newMatch, []);
    }, [commitMatchUpdate, match?.teamA?.players, match?.teamB?.players]);

    const addBall = useCallback(async (runs, extraType = 'NONE', isWicket = false, wicketType = null, wicketMeta = null, isNextFreeHit = false) => {
        const prev = matchRef.current;
        if (!prev || prev.status === 'COMPLETED' || prev.isFirstInningsComplete) return;

        const nextHistory = [...historyRef.current, JSON.parse(JSON.stringify(prev))];
        const newMatch = JSON.parse(JSON.stringify(prev));
        const innings = newMatch.innings[newMatch.currentInningsIndex];
        const battingTeam = innings.battingTeamId === newMatch.teamA?.id ? newMatch.teamA : newMatch.teamB;
        const effectiveLineupSize = getEffectiveLineupSize(battingTeam);
        if (effectiveLineupSize < 2) return;

        const isIllegal = extraType === 'WD' || extraType === 'NB';
        const isByeOrLB = extraType === 'BY' || extraType === 'LB';

        // 1. Update Totals & Ball Detail
        const extraRun = (extraType === 'WD' || extraType === 'NB') ? 1 : 0;
        const totalRunsForBall = extraRun + runs;

        innings.totalRuns += totalRunsForBall;
        if (!isIllegal) innings.totalBalls += 1;
        if (isWicket) {
            innings.totalWickets += 1;
            innings.lastWicketScore = innings.totalRuns;
            innings.ballsAtLastWicket = innings.totalBalls;
        }

        const ballRecord = {
            runs,
            extraType,
            isWicket,
            strikerId: innings.strikerId,
            bowlerId: innings.currentBowlerId,
            timestamp: Date.now(),
            wicketType
        };
        if (wicketMeta?.fielderId) ballRecord.fielderId = wicketMeta.fielderId;
        if (wicketMeta?.assistId) ballRecord.assistId = wicketMeta.assistId;
        if (wicketMeta?.dismissedPlayerId) ballRecord.dismissedPlayerId = wicketMeta.dismissedPlayerId;
        innings.balls.push(ballRecord);

        // 2. Update Batsman Stats
        const batsmanRuns = (extraType === 'NB' || extraType === 'NONE') ? runs : 0;
        const dismissedBatterId = isWicket ? (wicketMeta?.dismissedPlayerId || innings.strikerId) : null;
        const striker = innings.battingStats.find(p => p.id === innings.strikerId);
        if (striker) {
            striker.runs += batsmanRuns;
            // No Balls, Byes, and Leg Byes count as balls faced, Wides do not
            if (extraType !== 'WD') striker.balls += 1;
            if (batsmanRuns === 4) striker.fours += 1;
            if (batsmanRuns === 6) striker.sixes += 1;
        }
        if (isWicket && dismissedBatterId) {
            const dismissedBatter = innings.battingStats.find(p => p.id === dismissedBatterId);
            if (dismissedBatter) dismissedBatter.dismissed = true;
        }

        // 3. Update Bowler Stats
        const bowler = innings.bowlingStats.find(p => p.id === innings.currentBowlerId);
        if (bowler) {
            // Bowler is NOT charged for Byes or Leg Byes
            const bowlerRunsForBall = isByeOrLB ? 0 : totalRunsForBall;
            bowler.runs += bowlerRunsForBall;

            if (isWicket && !NON_BOWLER_WICKET_TYPES.has(wicketType)) {
                bowler.wickets += 1;
            }

            const previousTotalBalls = resolveBowlerTotalBalls(bowler);
            const hasKnownOverRuns = typeof bowler.currentOverRuns === 'number' && !Number.isNaN(bowler.currentOverRuns);
            const startingOverRuns = hasKnownOverRuns
                ? bowler.currentOverRuns
                : (previousTotalBalls % 6 === 0 ? 0 : null);

            bowler.totalBalls = previousTotalBalls + (isIllegal ? 0 : 1);
            bowler.currentOverRuns = startingOverRuns === null ? null : startingOverRuns + bowlerRunsForBall;
            if (!isIllegal && bowler.totalBalls > 0 && bowler.totalBalls % 6 === 0) {
                if (bowler.currentOverRuns === 0) {
                    bowler.maidens = (Number(bowler.maidens) || 0) + 1;
                }
                bowler.currentOverRuns = 0;
            }
            const ballsInOver = bowler.totalBalls % 6;
            const completedOvers = Math.floor(bowler.totalBalls / 6);
            bowler.overs = ballsInOver === 0 ? completedOvers : parseFloat(`${completedOvers}.${ballsInOver}`);
        }

        // 4. Clear dismissed batter BEFORE strike/over rotations so the surviving batter
        // moves to the correct end and the empty slot prompts for the incoming batter.
        if (isWicket && dismissedBatterId) {
            if (innings.strikerId === dismissedBatterId) innings.strikerId = null;
            if (innings.nonStrikerId === dismissedBatterId) innings.nonStrikerId = null;
        }

        if (runs % 2 !== 0) {
            const temp = innings.strikerId;
            innings.strikerId = innings.nonStrikerId;
            innings.nonStrikerId = temp;
        }

        if (!isIllegal && innings.totalBalls % 6 === 0 && innings.totalBalls > 0) {
            const temp = innings.strikerId;
            innings.strikerId = innings.nonStrikerId;
            innings.nonStrikerId = temp;
            innings.currentBowlerId = null;
        }

        // Persist Free Hit state on active innings
        if (extraType === 'NB') {
            innings.isFreeHit = Boolean(isNextFreeHit);
        } else if (extraType === 'NONE' || extraType === 'BY' || extraType === 'LB') {
            innings.isFreeHit = false;
        }

        // 5. Completion Logic
        const oversLimit = Number(newMatch.oversPerInnings);
        const isOversDone = innings.totalBalls >= (oversLimit * 6);

        // A team is All Out if they have no more batsmen left to bat.
        // totalWickets count should be effectiveLineupSize - 1 (capped at 10 wickets for 11+ squad rosters).
        const totalWicketsPossible = Math.max(0, effectiveLineupSize - 1);
        const isAllOut = effectiveLineupSize >= 2 && (innings.totalWickets >= totalWicketsPossible || innings.totalWickets === effectiveLineupSize);

        if (newMatch.currentInningsIndex === 1) {
            const target = newMatch.innings[0].totalRuns + 1;
            if (innings.totalRuns >= target) {
                newMatch.status = 'COMPLETED';
                newMatch.completedAt = Date.now();
                newMatch.winnerId = battingTeam.id;
                const wicketsLeft = Math.max(0, totalWicketsPossible - innings.totalWickets);
                newMatch.result = `${battingTeam.name} won by ${wicketsLeft} wicket${wicketsLeft !== 1 ? 's' : ''}`;
            } else if (isAllOut || isOversDone) {
                newMatch.status = 'COMPLETED';
                newMatch.completedAt = Date.now();
                if (innings.totalRuns === target - 1) {
                    newMatch.result = "Match Tied";
                    newMatch.winnerId = 'TIE';
                } else {
                    const runsMargin = (target - 1) - innings.totalRuns;
                    const bowlingTeam = innings.bowlingTeamId === newMatch.teamA.id ? newMatch.teamA : newMatch.teamB;
                    newMatch.result = `${bowlingTeam.name} won by ${runsMargin} run${runsMargin !== 1 ? 's' : ''}`;
                    newMatch.winnerId = bowlingTeam.id;
                }
            }
        } else if ((isOversDone || isAllOut) && newMatch.currentInningsIndex === 0) {
            newMatch.isFirstInningsComplete = true;
        }

        commitMatchUpdate(newMatch, nextHistory);
    }, [commitMatchUpdate]);

    const setBatsman = useCallback(async (strikerId, nonStrikerId) => {
        const prev = matchRef.current;
        if (!prev) return;
        const newMatch = JSON.parse(JSON.stringify(prev));
        const innings = newMatch.innings[newMatch.currentInningsIndex];
        if (strikerId) innings.strikerId = strikerId;
        if (nonStrikerId) innings.nonStrikerId = nonStrikerId;
        commitMatchUpdate(newMatch);
    }, [commitMatchUpdate]);

    const setBowler = useCallback(async (bowlerId) => {
        const prev = matchRef.current;
        if (!prev) return;
        const newMatch = JSON.parse(JSON.stringify(prev));
        const innings = newMatch.innings[newMatch.currentInningsIndex];
        innings.currentBowlerId = bowlerId;
        commitMatchUpdate(newMatch);
    }, [commitMatchUpdate]);

    const swapBatsmen = useCallback(async () => {
        const prev = matchRef.current;
        if (!prev) return;
        const newMatch = JSON.parse(JSON.stringify(prev));
        const innings = newMatch.innings[newMatch.currentInningsIndex];
        const temp = innings.strikerId;
        innings.strikerId = innings.nonStrikerId;
        innings.nonStrikerId = temp;
        commitMatchUpdate(newMatch);
    }, [commitMatchUpdate]);

    return {
        match,
        addBall,
        undoLastBall,
        canUndo: history.length > 0,
        startSecondInnings,
        setBatsman,
        setBowler,
        swapBatsmen
    };
};
