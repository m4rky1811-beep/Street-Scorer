import React, { useRef, useEffect } from 'react';
import { Button, EmptyState } from '../components/Common';
import { playersDB, teamsDB, tournamentsDB } from '../utils/db';
import { fetchMatchById, fetchTournamentById, fetchTeamById } from '../utils/syncService';
import html2pdf from 'html2pdf.js';
import { usePlayerMap } from '../hooks/usePlayers';

export const Scorecard = ({ match, selectedTeamId, onBack, downloadOnMount, onDownloadComplete, onSelectPlayer, isReadOnly = false }) => {
    const scorecardRef = useRef();
    const [activeInnings, setActiveInnings] = React.useState(0);
    const [isGeneratingPDF, setIsGeneratingPDF] = React.useState(false);
    const { playerMap, resolvePlayer, ensurePlayersLoaded } = usePlayerMap();
    const [detailTab, setDetailTab] = React.useState(['SCHEDULED', 'UPCOMING'].includes(match?.status) ? 'info' : 'scorecard');
    const [resolvedSquadPlayers, setResolvedSquadPlayers] = React.useState({ teamA: [], teamB: [] });
    const [activeSquadTeam, setActiveSquadTeam] = React.useState('A');

    useEffect(() => {
        if (match) {
            setDetailTab(['SCHEDULED', 'UPCOMING'].includes(match.status) && !(match.innings || []).length ? 'info' : 'scorecard');
            if (match.status === 'LIVE') {
                setActiveInnings(match.currentInningsIndex);
            } else if (selectedTeamId) {
                const index = (match.innings || []).findIndex(inn => inn.battingTeamId === selectedTeamId);
                if (index !== -1) setActiveInnings(index);
                else setActiveInnings(0);
            } else {
                setActiveInnings(0);
            }
        }
    }, [match, selectedTeamId]);

    useEffect(() => {
        if (downloadOnMount && match) {
            // Short delay to ensure rendering is complete
            const timer = setTimeout(() => {
                handleDownloadPDF();
                if (onDownloadComplete) onDownloadComplete();
            }, 800);
            return () => clearTimeout(timer);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [downloadOnMount]);

    useEffect(() => {
        if (!match) return undefined;
        let cancelled = false;
        const loadSquads = async () => {
            try {
                const cleanPlayerName = (value) => {
                    const text = String(value || '').trim();
                    if (!text || /^unknown(\s+player)?$/i.test(text)) return '';
                    return text;
                };

                const [savedTeams, tournaments] = await Promise.all([
                    teamsDB.getAll(), tournamentsDB.getPublicAll()
                ]);
                const teamById = new Map((savedTeams || []).map(team => [team.id, team]));
                (tournaments || []).forEach(tournament => (tournament.teams || []).forEach(team => teamById.set(team.id, team)));

                const initialTeamA = match.teamA?.players?.length ? match.teamA : teamById.get(match.teamA?.id) || match.teamA;
                const initialTeamB = match.teamB?.players?.length ? match.teamB : teamById.get(match.teamB?.id) || match.teamB;
                const rosterRefs = [
                    ...(initialTeamA?.players || []),
                    ...(initialTeamB?.players || [])
                ];
                const loadedPlayerMap = ensurePlayersLoaded && rosterRefs.length > 0
                    ? await ensurePlayersLoaded(rosterRefs)
                    : playerMap;
                if (cancelled) return;
                const players = await playersDB.getAll();
                if (cancelled) return;
                const playerById = new Map();
                Object.entries(playerMap || {}).forEach(([playerId, player]) => {
                    if (playerId && player) playerById.set(playerId, player);
                });
                Object.entries(loadedPlayerMap || {}).forEach(([playerId, player]) => {
                    if (playerId && player) playerById.set(playerId, { ...(playerById.get(playerId) || {}), ...player });
                });
                (players || []).forEach(player => {
                    if (player?.id) playerById.set(player.id, { ...(playerById.get(player.id) || {}), ...player });
                });

                const matchStatNames = new Map();
                const collectInningsNames = (inningsList = []) => {
                    (inningsList || []).forEach(inn => {
                        (inn?.battingStats || []).forEach(stat => {
                            const cleaned = cleanPlayerName(stat?.name);
                            if (stat?.id && cleaned) matchStatNames.set(stat.id, cleaned);
                        });
                        (inn?.bowlingStats || []).forEach(stat => {
                            const cleaned = cleanPlayerName(stat?.name);
                            if (stat?.id && cleaned) matchStatNames.set(stat.id, cleaned);
                        });
                    });
                };
                collectInningsNames(match.innings);

                const resolveTeamSquad = (team, cloudMatchTeam = null) => {
                    const storedTeam = teamById.get(team?.id);
                    const rosterTeam = team?.players?.length ? team : cloudMatchTeam?.players?.length ? cloudMatchTeam : storedTeam || team;
                    const teamPlayerNames = {
                        ...(storedTeam?.playerNames || {}),
                        ...(cloudMatchTeam?.playerNames || {}),
                        ...(team?.playerNames || {}),
                        ...(rosterTeam?.playerNames || {})
                    };
                    return (rosterTeam?.players || []).map(playerRef => {
                        const id = typeof playerRef === 'string' ? playerRef : playerRef?.id || playerRef?.resolvedPlayer?.id;
                        const savedPlayer = playerById.get(id) || playerRef?.resolvedPlayer || {};
                        const refName = typeof playerRef === 'object'
                            ? cleanPlayerName(playerRef?.name || playerRef?.fullName || playerRef?.tempName || playerRef?.resolvedPlayer?.fullName || playerRef?.resolvedPlayer?.name)
                            : (/^[a-z0-9_-]{16,}$/i.test(playerRef) ? '' : cleanPlayerName(playerRef));
                        const name = refName
                            || cleanPlayerName(savedPlayer.fullName)
                            || cleanPlayerName(savedPlayer.name)
                            || cleanPlayerName(savedPlayer.displayName)
                            || cleanPlayerName(teamPlayerNames[id])
                            || cleanPlayerName(matchStatNames.get(id))
                            || '';
                        const role = playerRef?.role && !['player', 'member'].includes(String(playerRef.role).toLowerCase())
                            ? playerRef.role
                            : savedPlayer.role || savedPlayer.playerRole || savedPlayer.type;
                        const stats = savedPlayer.stats || {};
                        const battingRuns = Number(stats.batting?.runs || 0);
                        const wickets = Number(stats.bowling?.wickets || 0);
                        const displayRole = role
                            ? String(role).replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase())
                            : wickets > 0 && battingRuns > 0 ? 'All Rounder' : wickets > 0 ? 'Bowler' : 'Batter';
                        return {
                            id,
                            name: name || 'Unknown player',
                            role: displayRole,
                            image: savedPlayer.profilePhotoUrl || savedPlayer.photoUrl || savedPlayer.avatarUrl || savedPlayer.imageUrl || playerRef?.profilePhotoUrl || playerRef?.photoUrl || ''
                        };
                    }).filter(player => player.name);
                };

                let cloudMatch = null;
                let squads = {
                    teamA: resolveTeamSquad(match.teamA),
                    teamB: resolveTeamSquad(match.teamB)
                };
                let unresolvedIds = [...squads.teamA, ...squads.teamB]
                    .filter(p => p.name === 'Unknown player' && p.id)
                    .map(p => p.id);
                if (unresolvedIds.length > 0) {
                    const cachedDisplays = await playersDB.getPublicDisplayByIds(unresolvedIds).catch(() => ({}));
                    if (cancelled) return;
                    Object.entries(cachedDisplays || {}).forEach(([playerId, player]) => {
                        if (playerId && player) {
                            playerById.set(playerId, { ...(playerById.get(playerId) || {}), ...player });
                        }
                    });
                    squads = {
                        teamA: resolveTeamSquad(match.teamA),
                        teamB: resolveTeamSquad(match.teamB)
                    };
                    unresolvedIds = [...squads.teamA, ...squads.teamB]
                        .filter(p => p.name === 'Unknown player' && p.id)
                        .map(p => p.id);
                }
                const hasUnresolved = unresolvedIds.length > 0 || [...squads.teamA, ...squads.teamB].some(p => p.name === 'Unknown player');
                if (hasUnresolved) {
                    const [fetchedMatch, fetchedTour, fetchedTeamA, fetchedTeamB] = await Promise.all([
                        match.id ? fetchMatchById(match.id).catch(() => null) : Promise.resolve(null),
                        match.tournamentId ? fetchTournamentById(match.tournamentId).catch(() => null) : Promise.resolve(null),
                        match.teamA?.id ? fetchTeamById(match.teamA.id).catch(() => null) : Promise.resolve(null),
                        match.teamB?.id ? fetchTeamById(match.teamB.id).catch(() => null) : Promise.resolve(null)
                    ]);
                    if (cancelled) return;
                    if (fetchedTour?.teams) {
                        fetchedTour.teams.forEach(t => {
                            if (t?.id) teamById.set(t.id, { ...(teamById.get(t.id) || {}), ...t });
                        });
                    }
                    [fetchedTeamA, fetchedTeamB].forEach(t => {
                        if (t?.id) teamById.set(t.id, { ...(teamById.get(t.id) || {}), ...t });
                    });
                    if (fetchedMatch) {
                        cloudMatch = fetchedMatch;
                        collectInningsNames(fetchedMatch.innings);
                    }
                    squads = {
                        teamA: resolveTeamSquad(match.teamA, cloudMatch?.teamA),
                        teamB: resolveTeamSquad(match.teamB, cloudMatch?.teamB)
                    };
                }

                if (!cancelled) setResolvedSquadPlayers(squads);
            } catch (error) {
                console.error('Could not load match squads:', error);
            }
        };
        loadSquads();
        return () => { cancelled = true; };
    }, [match, ensurePlayersLoaded, playerMap]);

    if (!match) {
        return (
            <EmptyState
                icon="⚠️"
                title="No match data available"
                description="This match could not be found or has no recorded data."
            >
                {!isReadOnly && (
                    <Button variant="secondary" onClick={onBack} style={{ width: 'auto', padding: '10px 25px' }}>
                        ← Go Back
                    </Button>
                )}
            </EmptyState>
        );
    }

    const innings = match.innings || [];
    const isScheduledMatch = ['SCHEDULED', 'UPCOMING'].includes(match.status) && innings.length === 0;
    const rawMatchDate = match.date || match.matchDate || match.startDate;
    const parsedMatchDate = rawMatchDate ? new Date(rawMatchDate) : null;
    const matchDateLabel = parsedMatchDate && !Number.isNaN(parsedMatchDate.getTime())
        ? parsedMatchDate.toLocaleDateString()
        : 'Date not set';
    const getOverSummaries = innings => {
        let legalBalls = 0;
        const overs = [];
        (innings?.balls || []).forEach(ball => {
            const overIndex = Math.floor(legalBalls / 6);
            if (!overs[overIndex]) overs[overIndex] = { runs: 0, wickets: 0, balls: [] };
            const extra = ball.extraType === 'WD' || ball.extraType === 'NB' ? 1 : 0;
            const runs = Number(ball.runs) || 0;
            overs[overIndex].runs += runs + extra;
            if (ball.isWicket) overs[overIndex].wickets += 1;
            const ballLabel = ball.isWicket ? 'W' : ball.extraType && ball.extraType !== 'NONE' ? `${runs}${ball.extraType.toLowerCase()}` : String(runs);
            overs[overIndex].balls.push(ballLabel);
            if (ball.extraType !== 'WD' && ball.extraType !== 'NB') legalBalls += 1;
        });
        return overs;
    };

    const calculateStats = (innings) => {
        const battingStats = {};
        const bowlingStats = {};
        const extras = { wd: 0, nb: 0, b: 0, lb: 0, penalty: 0, total: 0 };
        const fow = [];
        let currentRuns = 0;
        let currentWickets = 0;
        let totalBalls = 0;

        if (!innings || !innings.battingTeamId) return { batting: [], bowling: [], extras, fow, totalRuns: 0, totalWickets: 0, totalBalls: 0 };

        // Initialize from template but RESET ALL STATS
        const battingTeam = innings.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;
        const bowlingTeam = innings.bowlingTeamId === match.teamA?.id ? match.teamA : match.teamB;
        const squadNameById = new Map(
            [...resolvedSquadPlayers.teamA, ...resolvedSquadPlayers.teamB]
                .filter(item => item?.id && item?.name && !/^unknown(\s+player)?$/i.test(String(item.name).trim()))
                .map(item => [item.id, item.name])
        );
        const resolveStatName = (p, team) => {
            if (p.name && !/^unknown(\s+player)?$/i.test(String(p.name).trim())) return p.name;
            const resolved = resolvePlayer(p.id, team?.playerNames)?.name;
            if (resolved && !/^unknown(\s+player)?$/i.test(String(resolved).trim())) return resolved;
            return squadNameById.get(p.id) || p.name || 'Unknown';
        };

        if (innings.battingStats) {
            innings.battingStats.forEach(p => {
                battingStats[p.id] = {
                    id: p.id,
                    name: resolveStatName(p, battingTeam),
                    runs: 0,
                    balls: 0,
                    fours: 0,
                    sixes: 0,
                    dismissed: false,
                    isBatting: false,
                    outDesc: ''
                };
            });
        }

        if (innings.bowlingStats) {
            innings.bowlingStats.forEach(p => {
                bowlingStats[p.id] = {
                    id: p.id,
                    name: resolveStatName(p, bowlingTeam),
                    totalBalls: 0,
                    runs: 0,
                    wickets: 0,
                    maidens: 0
                };
            });
        }

        // Current status is still useful for markings
        if (innings.strikerId && battingStats[innings.strikerId]) battingStats[innings.strikerId].isBatting = true;
        if (innings.nonStrikerId && battingStats[innings.nonStrikerId]) battingStats[innings.nonStrikerId].isBatting = true;

        const resolveFielderName = (playerId) => {
            if (!playerId) return '';
            const bowlerEntryName = bowlingStats[playerId]?.name;
            if (bowlerEntryName && !/^unknown(\s+player)?$/i.test(String(bowlerEntryName).trim())) {
                return bowlerEntryName;
            }
            const resolved = resolvePlayer(playerId, bowlingTeam?.playerNames)?.name;
            if (resolved && !/^unknown(\s+player)?$/i.test(String(resolved).trim())) return resolved;
            return squadNameById.get(playerId) || '';
        };

        const formatWicketDesc = (ball) => {
            const bowlerName = bowlingStats[ball.bowlerId]?.name || 'Bowler';
            const fielderName = resolveFielderName(ball.fielderId);
            const assistName = resolveFielderName(ball.assistId);
            const wType = String(ball.wicketType || '').toUpperCase().replace(/\s+/g, '_');

            switch (wType) {
                case 'BOWLED':
                    return `b ${bowlerName}`;
                case 'CAUGHT':
                    if (ball.fielderId && ball.fielderId === ball.bowlerId) {
                        return `c & b ${bowlerName}`;
                    }
                    return fielderName ? `c ${fielderName} b ${bowlerName}` : `c b ${bowlerName}`;
                case 'LBW':
                    return `lbw b ${bowlerName}`;
                case 'STUMPED':
                    return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
                case 'RUN_OUT': {
                    const fielders = [fielderName, assistName && assistName !== fielderName ? assistName : ''].filter(Boolean);
                    return fielders.length ? `run out (${fielders.join(' / ')})` : 'run out';
                }
                case 'HIT_WICKET':
                    return `hit wicket b ${bowlerName}`;
                case 'OBSTRUCTING_FIELD':
                    return 'obstructing the field';
                case 'RETIRED_HURT':
                case 'RETIRED_OUT':
                    return wType.toLowerCase().replace('_', ' ');
                default:
                    return `b ${bowlerName}`;
            }
        };

        innings.balls.forEach((ball) => {
            const isIllegal = ball.extraType === 'WD' || ball.extraType === 'NB';

            if (ball.extraType === 'WD') {
                extras.wd += (1 + ball.runs);
                extras.total += (1 + ball.runs);
                currentRuns += (1 + ball.runs);
            } else if (ball.extraType === 'NB') {
                extras.nb += (1 + ball.runs);
                extras.total += (1 + ball.runs);
                currentRuns += (1 + ball.runs);
            } else {
                currentRuns += ball.runs;
                if (!isIllegal) totalBalls += 1;
            }

            // Batsman Stats
            const striker = battingStats[ball.strikerId];
            if (striker) {
                // Batsman gets runs for NB but not WD
                const batsmanRuns = (ball.extraType === 'NB' || ball.extraType === 'NONE' || !ball.extraType) ? ball.runs : 0;
                striker.runs += batsmanRuns;
                if (ball.extraType !== 'WD') striker.balls += 1;
                if (batsmanRuns === 4) striker.fours += 1;
                if (batsmanRuns === 6) striker.sixes += 1;
            }

            if (ball.isWicket) {
                currentWickets += 1;
                const striker = battingStats[ball.strikerId];
                if (striker) {
                    striker.dismissed = true;
                    striker.isBatting = false;
                    striker.outDesc = formatWicketDesc(ball);
                }
                const over = `${Math.floor(totalBalls / 6)}.${totalBalls % 6}`;
                fow.push({ wickets: currentWickets, runs: currentRuns, player: striker?.name || 'Unknown', over });
            }

            // Bowler Stats
            const bowler = bowlingStats[ball.bowlerId];
            if (bowler) {
                const totalRunsForBall = ((ball.extraType === 'WD' || ball.extraType === 'NB') ? 1 : 0) + ball.runs;
                bowler.runs += totalRunsForBall;
                if (!isIllegal) bowler.totalBalls += 1;
                if (ball.isWicket) bowler.wickets += 1;
            }
        });

        // Audit Log
        const sumBatsmanRuns = Object.values(battingStats).reduce((sum, p) => sum + p.runs, 0);
        console.log(`[Scorecard Audit] Team Total: ${currentRuns}, Batsman Sum: ${sumBatsmanRuns}, Extras: ${extras.total}, Match: ${sumBatsmanRuns + extras.total === currentRuns ? 'PASS' : 'FAIL'}`);

        const formattedBatting = Object.values(battingStats).filter(p => p.balls > 0 || p.isBatting || p.dismissed);
        const formattedBowling = Object.values(bowlingStats).filter(p => p.totalBalls > 0 || p.runs > 0 || p.id === innings.currentBowlerId);

        return { batting: formattedBatting, bowling: formattedBowling, extras, fow, totalRuns: currentRuns, totalWickets: currentWickets, totalBalls };
    };

    return (
        <div className="scorecard-screen" style={{ animation: 'fadeIn 0.5s ease-out', paddingBottom: isReadOnly ? '0' : '2rem' }}>
            {!isReadOnly && (
                <div className="scorecard-header-bar">
                    <Button variant="secondary" onClick={onBack} style={{ width: 'auto', flexShrink: 0, padding: '6px 10px', fontSize: '0.85rem' }}>
                        ← Back
                    </Button>
                    <h2 className="scorecard-header-title">{detailTab === 'scorecard' ? 'Match Scorecard' : 'Match Details'}</h2>
                    {!isScheduledMatch && detailTab === 'scorecard' && <div className="scorecard-header-actions">
                        <Button
                            onClick={() => handleDownloadPDF()}
                            style={{ width: 'auto', padding: '6px 10px', fontSize: '0.76rem', lineHeight: 1.2, whiteSpace: 'nowrap', background: 'var(--success)' }}
                        >
                            📥 Download (PDF)
                        </Button>
                    </div>}
                </div>
            )}

            <div className="scheduled-match-tabs" role="tablist" aria-label="Match details">
                    {['info', 'scorecard', 'squads', 'overs', 'graphs'].map(tab => (
                        <button
                            key={tab}
                            type="button"
                            role="tab"
                            aria-selected={detailTab === tab}
                            className={detailTab === tab ? 'active' : ''}
                            onClick={() => setDetailTab(tab)}
                        >{tab === 'info' ? 'Info' : tab === 'graphs' ? 'Graphs' : tab.charAt(0).toUpperCase() + tab.slice(1)}</button>
                    ))}
            </div>

            {detailTab === 'scorecard' && <div style={{
                display: 'flex',
                gap: '4px',
                background: 'var(--surface-subtle, #F1F5F9)',
                border: '1px solid var(--card-gray, #E5E7EB)',
                padding: '4px',
                borderRadius: '12px',
                marginBottom: '1.5rem',
                position: 'relative',
                zIndex: 1
            }}>
                {innings.map((inn, idx) => {
                    const team = inn.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;
                    const isActive = activeInnings === idx;
                    return (
                        <button
                            key={idx}
                            onClick={() => setActiveInnings(idx)}
                            style={{
                                flex: 1,
                                padding: '10px',
                                border: 'none',
                                borderRadius: '8px',
                                background: isActive ? 'var(--selected-bg)' : 'transparent',
                                color: isActive ? 'var(--selected-text)' : 'var(--text-secondary)',
                                fontSize: '0.85rem',
                                fontWeight: isActive ? 'bold' : 'normal',
                                cursor: 'pointer',
                                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                transform: isActive ? 'scale(1.02)' : 'scale(1)',
                                boxShadow: isActive ? '0 4px 12px rgba(21, 128, 61, 0.16)' : 'none'
                            }}
                        >
                            {team?.name || 'Team'}
                        </button>
                    );
                })}
            </div>}

            {detailTab === 'info' && (
                <section className="scheduled-match-info-panel">
                    <h3 className="match-details-section-title">Match Information</h3>
                    <div className="scheduled-match-info-grid">
                        <div><span>Status</span><strong>{match.status === 'LIVE' ? 'Live' : match.status === 'COMPLETED' ? 'Completed' : 'Upcoming'}</strong></div>
                        <div><span>Match date</span><strong>{matchDateLabel}</strong></div>
                        <div><span>Start time</span><strong>{match.time || 'Time not set'}</strong></div>
                        <div><span>Ground / Venue</span><strong>{match.venue || 'Venue not set'}</strong></div>
                        <div><span>Overs</span><strong>{match.oversPerInnings ? `${match.oversPerInnings} ${Number(match.oversPerInnings) === 1 ? 'over' : 'overs'}` : 'Not set'}</strong></div>
                        <div><span>Ball type</span><strong>{match.ballType === 'TENNIS' ? 'Tennis Ball' : match.ballType === 'LEATHER' ? 'Leather Ball' : match.ballType || 'Not set'}</strong></div>
                        <div><span>Competition</span><strong>{(match.tournamentId || match.tournamentName) ? ([match.tournamentName, match.stage].filter(Boolean).join(' · ') || 'Tournament') : 'Quick Match'}</strong></div>
                    </div>
                </section>
            )}

            {detailTab === 'squads' && (
                <div className="match-details-squad-view">
                    <h3 className="match-details-squad-title">{[match.teamA?.shortName || match.teamA?.name, match.teamB?.shortName || match.teamB?.name].filter(Boolean).join(' & ')} Squad</h3>
                    <div className="match-details-squad-picker" role="tablist" aria-label="Select team squad">
                        {[['A', match.teamA], ['B', match.teamB]].map(([side, team]) => (
                            <button
                                key={team?.id || side}
                                type="button"
                                role="tab"
                                aria-selected={activeSquadTeam === side}
                                className={activeSquadTeam === side ? 'active' : ''}
                                onClick={() => setActiveSquadTeam(side)}
                            >{team?.shortName || team?.name || `Team ${side}`}</button>
                        ))}
                    </div>
                    {(() => {
                        const squad = activeSquadTeam === 'A' ? resolvedSquadPlayers.teamA : resolvedSquadPlayers.teamB;
                        return squad.length > 0 ? (
                            <div className="match-details-squad-player-grid">
                                {squad.map((player, index) => (
                                    <button
                                        key={player.id || `${player.name}-${index}`}
                                        type="button"
                                        className="match-details-squad-player"
                                        onClick={() => player.id && onSelectPlayer?.(player.id)}
                                        disabled={!player.id || !onSelectPlayer}
                                    >
                                        <img src={player.image || '/player-avatar.jpg'} alt="" onError={event => { event.currentTarget.src = '/player-avatar.jpg'; }} />
                                        <span>
                                            <strong>{player.name}</strong>
                                            <small>{player.role}</small>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        ) : <p className="match-details-squad-empty">Squad details are not available yet.</p>;
                    })()}
                </div>
            )}

            {detailTab === 'overs' && (
                <div className="match-detail-data-panel">
                    {innings.length ? innings.map((inn, inningsIndex) => {
                        const team = inn.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;
                        const overs = getOverSummaries(inn);
                        return <section key={`${inn.battingTeamId}-${inningsIndex}`} className="match-over-innings">
                            <h3>{team?.name || 'Team'} · {inningsIndex === 0 ? '1st' : '2nd'} innings</h3>
                            {overs.length ? <div className="match-over-list">{overs.map((over, index) => (
                                <div className="match-over-row" key={index}>
                                    <strong>Over {index + 1}</strong>
                                    <span>{over.balls.join(' · ') || '—'}</span>
                                    <b>{over.runs} runs{over.wickets ? `, ${over.wickets} wicket${over.wickets > 1 ? 's' : ''}` : ''}</b>
                                </div>
                            ))}</div> : <p>No overs have been bowled yet.</p>}
                        </section>;
                    }) : <p>No overs have been bowled yet.</p>}
                </div>
            )}

            {detailTab === 'graphs' && (
                <div className="match-detail-data-panel">
                    {innings.some(inn => getOverSummaries(inn).length) ? (() => {
                        const seriesColors = ['#16803D', '#EF4444'];
                        const seriesList = innings
                            .map((inn, inningsIndex) => {
                                const team = inn.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;
                                const overs = getOverSummaries(inn);
                                if (!overs.length) return null;
                                let cumulative = 0;
                                const points = [{ over: 0, runs: 0, wickets: 0, label: 'Start' }];
                                overs.forEach((over, idx) => {
                                    cumulative += over.runs;
                                    points.push({
                                        over: idx + 1,
                                        runs: cumulative,
                                        wickets: over.wickets || 0
                                    });
                                });
                                return {
                                    key: `${inn.battingTeamId || inningsIndex}-${inningsIndex}`,
                                    teamName: team?.name || `Team ${inningsIndex + 1}`,
                                    shortName: team?.shortName || team?.name || `T${inningsIndex + 1}`,
                                    totalRuns: Number(inn.totalRuns ?? cumulative) || cumulative,
                                    totalWickets: Number(inn.totalWickets) || 0,
                                    totalBalls: Number(inn.totalBalls) || 0,
                                    overs,
                                    points,
                                    color: seriesColors[inningsIndex % seriesColors.length]
                                };
                            })
                            .filter(Boolean);

                        const maxOvers = Math.max(
                            Number(match.oversPerInnings) || 0,
                            ...seriesList.map(s => s.overs.length),
                            1
                        );
                        const rawMaxRuns = Math.max(
                            ...seriesList.flatMap(s => s.points.map(p => p.runs)),
                            10
                        );
                        const yStep = rawMaxRuns <= 25
                            ? 5
                            : rawMaxRuns <= 60
                                ? 10
                                : rawMaxRuns <= 150
                                    ? 25
                                    : Math.ceil(rawMaxRuns / 5 / 10) * 10;
                        const yMax = Math.max(yStep, Math.ceil(rawMaxRuns / yStep) * yStep);
                        const yTicks = [];
                        for (let v = 0; v <= yMax; v += yStep) yTicks.push(v);

                        const xStep = maxOvers <= 10 ? 1 : maxOvers <= 25 ? 5 : 10;
                        const xTicks = [];
                        for (let ov = 0; ov <= maxOvers; ov += xStep) xTicks.push(ov);
                        if (xTicks[xTicks.length - 1] !== maxOvers) xTicks.push(maxOvers);

                        const pad = { left: 50, right: 24, top: 24, bottom: 38 };
                        const svgWidth = 520;
                        const svgHeight = 265;
                        const plotW = svgWidth - pad.left - pad.right;
                        const plotH = svgHeight - pad.top - pad.bottom;
                        const toX = (over) => pad.left + (over / maxOvers) * plotW;
                        const toY = (runs) => pad.top + plotH - (runs / yMax) * plotH;

                        let footerNote = match.result || '';
                        if (!footerNote && match.status === 'LIVE' && seriesList.length >= 2) {
                            const target = seriesList[0].totalRuns + 1;
                            const chasing = seriesList[1];
                            const needed = Math.max(0, target - chasing.totalRuns);
                            const maxBalls = (Number(match.oversPerInnings) || 0) * 6;
                            const remBalls = Math.max(0, maxBalls - chasing.totalBalls);
                            const rrr = remBalls > 0 ? ((needed * 6) / remBalls).toFixed(2) : '0.00';
                            if (maxBalls > 0 && needed > 0 && remBalls > 0) {
                                footerNote = `${chasing.teamName} need ${needed} more to win from ${remBalls} balls (RRR ${rrr})`;
                            }
                        } else if (!footerNote && seriesList.length === 1) {
                            const first = seriesList[0];
                            const crr = first.totalBalls > 0 ? ((first.totalRuns * 6) / first.totalBalls).toFixed(2) : '0.00';
                            footerNote = `${first.teamName}: ${first.totalRuns}/${first.totalWickets} (${Math.floor(first.totalBalls / 6)}.${first.totalBalls % 6} ov · CRR ${crr})`;
                        }

                        return (
                            <section className="match-graph-innings match-graph-comparison">
                                <div className="match-graph-header">
                                    <h3>SCORING COMPARISON</h3>
                                    <div className="match-graph-legend">
                                        {seriesList.map(series => (
                                            <span
                                                key={series.key}
                                                className="match-graph-legend-pill"
                                                style={{
                                                    borderColor: series.color,
                                                    color: series.color,
                                                    background: `${series.color}14`
                                                }}
                                            >
                                                <span className="match-graph-legend-dot" style={{ background: series.color }} />
                                                {series.shortName} ({series.totalRuns}/{series.totalWickets})
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} role="img" aria-label="Scoring comparison by over">
                                    <text x={pad.left - 8} y={14} className="graph-axis-title" textAnchor="end">RUNS</text>
                                    {yTicks.map(tick => {
                                        const y = toY(tick);
                                        return (
                                            <g key={`y-${tick}`}>
                                                <line
                                                    x1={pad.left}
                                                    y1={y}
                                                    x2={svgWidth - pad.right}
                                                    y2={y}
                                                    className={tick === 0 ? 'graph-axis-line' : 'graph-grid-line'}
                                                />
                                                <text x={pad.left - 8} y={y + 3.5} className="graph-tick-y" textAnchor="end">
                                                    {tick}
                                                </text>
                                            </g>
                                        );
                                    })}
                                    <line x1={pad.left} y1={pad.top} x2={pad.left} y2={pad.top + plotH} className="graph-axis-line" />

                                    {xTicks.map(tick => {
                                        const x = toX(tick);
                                        return (
                                            <g key={`x-${tick}`}>
                                                <line x1={x} y1={pad.top + plotH} x2={x} y2={pad.top + plotH + 4} className="graph-axis-line" />
                                                <text x={x} y={pad.top + plotH + 17} className="graph-tick-x" textAnchor="middle">
                                                    {tick}
                                                </text>
                                            </g>
                                        );
                                    })}
                                    <text x={pad.left + plotW / 2} y={svgHeight - 4} className="graph-axis-title" textAnchor="middle">OVERS</text>

                                    {seriesList.map(series => {
                                        const polyPoints = series.points.map(p => `${toX(p.over)},${toY(p.runs)}`).join(' ');
                                        const lastPoint = series.points[series.points.length - 1];
                                        return (
                                            <g key={series.key}>
                                                {series.points.length > 1 && (
                                                    <>
                                                        <polyline
                                                            points={polyPoints}
                                                            fill="none"
                                                            stroke="#FFFFFF"
                                                            strokeWidth="6"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            opacity="0.85"
                                                        />
                                                        <polyline
                                                            points={polyPoints}
                                                            fill="none"
                                                            stroke={series.color}
                                                            strokeWidth="3.2"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                        />
                                                    </>
                                                )}
                                                {series.points.slice(1).map(point => {
                                                    const cx = toX(point.over);
                                                    const cy = toY(point.runs);
                                                    const isWicket = point.wickets > 0;
                                                    return (
                                                        <circle
                                                            key={`${series.key}-${point.over}`}
                                                            cx={cx}
                                                            cy={cy}
                                                            r={isWicket ? 5.5 : 3.2}
                                                            fill={series.color}
                                                            stroke={isWicket ? '#FFFFFF' : 'none'}
                                                            strokeWidth={isWicket ? 2 : 0}
                                                        />
                                                    );
                                                })}
                                                {lastPoint && (
                                                    <text
                                                        x={Math.min(svgWidth - 16, toX(lastPoint.over) + 6)}
                                                        y={Math.max(16, toY(lastPoint.runs) - 8)}
                                                        fill={series.color}
                                                        fontSize="11"
                                                        fontWeight="700"
                                                        textAnchor="middle"
                                                    >
                                                        {lastPoint.runs}
                                                    </text>
                                                )}
                                            </g>
                                        );
                                    })}
                                </svg>

                                <div className="match-graph-caption">
                                    <span>Rings show overs with wickets</span>
                                    {footerNote && <strong>{footerNote}</strong>}
                                </div>
                            </section>
                        );
                    })() : <p>The graph will appear after the first over.</p>}
                </div>
            )}

            {detailTab === 'scorecard' && <div ref={scorecardRef} className="scorecard-capture-area" style={{ background: 'var(--card-bg, #FFFFFF)', border: '1px solid var(--card-gray, #E5E7EB)', borderRadius: '16px' }}>
                <div className="pdf-only-label">Official Match Report</div>
                <div className="pdf-header" style={{ textAlign: 'center', padding: '20px 0' }}>
                    <h1 style={{ margin: '0 0 15px 0', fontSize: '1.5rem', color: 'var(--primary)' }}>
                        {match.result || (['SCHEDULED', 'UPCOMING'].includes(match.status) ? 'Scheduled Match' : 'Match in Progress')}
                    </h1>
                    <div className="match-meta" style={{ display: 'flex', justifyContent: 'center', gap: '20px', opacity: 0.7, fontSize: '0.85rem' }}>
                        <span>📍 {match.venue || 'Local Ground'}</span>
                        <span>📅 {matchDateLabel}{match.time ? ` · ${match.time}` : ''}</span>
                    </div>
                </div>

                {innings.length === 0 ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                        <h3 style={{ marginTop: 0 }}>Scorecard not available yet</h3>
                        <p style={{ marginBottom: 0 }}>Scoring will appear here once the match starts.</p>
                    </div>
                ) : innings.map((inn, idx) => {
                    const battingTeam = inn.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;
                    const { batting, bowling, extras, fow, totalRuns, totalWickets, totalBalls } = calculateStats(inn);
                    const crr = (totalRuns / (totalBalls / 6 || 1)).toFixed(2);

                    // In UI, only show active innings. In PDF capture, show all
                    const isVisible = activeInnings === idx || isGeneratingPDF;

                    return (
                        <div key={idx}
                            className={`${idx > 0 ? "pdf-page-break" : ""} ${!isVisible ? 'scorecard-inn-hidden' : 'scorecard-inn-visible'}`}
                            style={{
                                marginBottom: '2.5rem',
                                padding: '0 10px',
                                display: isVisible ? 'block' : 'none',
                                animation: isVisible && !isGeneratingPDF ? 'slideUp 0.4s ease-out' : 'none'
                            }}
                        >
                            <div style={{ background: 'var(--light, #F8FAFC)', padding: '10px 15px', borderRadius: '10px 10px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--glass-border, #E5E7EB)' }}>
                                <h3 style={{ margin: 0, fontSize: '1rem' }}>{battingTeam?.name || 'Team'} <span style={{ fontSize: '0.75rem', opacity: 0.5 }}>({idx === 0 ? '1st' : '2nd'} Innings)</span></h3>
                                <div className="crr-badge">CRR: {crr}</div>
                            </div>

                            {/* Batting Table */}
                            <table className="pro-table pro-batting-table">
                                <thead>
                                    <tr>
                                        <th style={{ width: '50%' }}>Batter</th>
                                        <th style={{ textAlign: 'center' }}>R</th>
                                        <th style={{ textAlign: 'center' }}>B</th>
                                        <th style={{ textAlign: 'center' }}>4s</th>
                                        <th style={{ textAlign: 'center' }}>6s</th>
                                        <th style={{ textAlign: 'right' }}>SR</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {batting.map(p => (
                                        <tr key={p.id}>
                                            <td>
                                                <span
                                                    className="pro-player-name"
                                                    style={{ cursor: onSelectPlayer ? 'pointer' : 'default' }}
                                                    onClick={() => !isReadOnly && onSelectPlayer && onSelectPlayer(p.id)}
                                                >
                                                    {p.name} {p.isBatting ? '*' : ''}
                                                </span>
                                                <span className="pro-dismissal">{p.dismissed ? (p.outDesc || 'Out') : (p.isBatting ? 'Not Out' : '')}</span>
                                            </td>
                                            <td className="pro-stat-bold">{p.runs}</td>
                                            <td className="pro-stat-muted">{p.balls}</td>
                                            <td className="pro-stat-muted" style={{ opacity: 0.5 }}>{p.fours}</td>
                                            <td className="pro-stat-muted" style={{ opacity: 0.5 }}>{p.sixes}</td>
                                            <td className="pro-stat-muted" style={{ color: 'var(--primary)', fontWeight: 'bold' }}>
                                                {p.balls > 0 ? ((p.runs / p.balls) * 100).toFixed(1) : '0.0'}
                                            </td>
                                        </tr>
                                    ))}
                                    {/* Extras Row */}
                                    <tr>
                                        <td>
                                            <span className="pro-player-name" style={{ fontSize: '0.8rem', opacity: 0.7 }}>Extras</span>
                                            <span className="pro-dismissal">(wd {extras.wd}, nb {extras.nb}, lb {extras.lb}, b {extras.b})</span>
                                        </td>
                                        <td className="pro-stat-bold" colSpan="5" style={{ textAlign: 'left', paddingLeft: '12px' }}>{extras.total}</td>
                                    </tr>
                                </tbody>
                            </table>

                            {/* Total Row */}
                            <div className="total-row">
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total ({Math.floor(totalBalls / 6)}.{totalBalls % 6} Overs)</div>
                                <div className="total-score">{totalRuns}/{totalWickets}</div>
                            </div>

                            {/* Bowling Table */}
                            <table className="pro-table pro-bowling-table" style={{ marginTop: '20px' }}>
                                <thead>
                                    <tr>
                                        <th style={{ width: '45%' }}>Bowler</th>
                                        <th style={{ textAlign: 'center' }}>O</th>
                                        <th style={{ textAlign: 'center' }}>M</th>
                                        <th style={{ textAlign: 'center' }}>R</th>
                                        <th style={{ textAlign: 'center' }}>W</th>
                                        <th style={{ textAlign: 'right' }}>Econ</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {bowling.map(p => {
                                        const overs = `${Math.floor(p.totalBalls / 6)}.${p.totalBalls % 6}`;
                                        const econ = p.totalBalls > 0 ? (p.runs / (p.totalBalls / 6)).toFixed(2) : (p.runs > 0 ? '∞' : '0.00');
                                        return (
                                            <tr key={p.id}>
                                                <td>
                                                    <span
                                                        className="pro-player-name"
                                                        style={{ cursor: onSelectPlayer ? 'pointer' : 'default' }}
                                                        onClick={() => !isReadOnly && onSelectPlayer && onSelectPlayer(p.id)}
                                                    >
                                                        {p.name} {p.id === inn.currentBowlerId && '*'}
                                                    </span>
                                                </td>
                                                <td className="pro-stat-muted">{overs}</td>
                                                <td className="pro-stat-muted">{p.maidens}</td>
                                                <td className="pro-stat-muted">{p.runs}</td>
                                                <td className="pro-stat-bold" style={{ color: 'var(--accent)' }}>{p.wickets}</td>
                                                <td className="pro-stat-muted" style={{ color: 'var(--primary)', fontWeight: 'bold' }}>{econ}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>

                            {/* Fall of Wickets */}
                            {fow.length > 0 && (
                                <div style={{ marginTop: '15px', padding: '12px', background: 'var(--light, #F8FAFC)', border: '1px solid var(--card-gray, #E5E7EB)', borderRadius: '10px' }}>
                                    <div className="crex-label" style={{ marginBottom: '8px' }}>Fall of Wickets</div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.75rem' }}>
                                        {fow.map((w, wIdx) => (
                                            <span key={wIdx} style={{ color: 'var(--text-secondary)' }}>
                                                {w.runs}-{w.wickets} ({w.player}, {w.over}){wIdx < fow.length - 1 ? ' | ' : ''}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}

                <div className="pdf-footer">
                    <div className="branding-logo">Street<span>Scorer</span></div>
                    <div>{new Date().toLocaleString()}</div>
                    <div>Prepared by StreetScorer App</div>
                </div>
            </div>}

        </div>
    );

    async function handleDownloadPDF() {
        setIsGeneratingPDF(true);
        // Wait for re-render
        await new Promise(resolve => setTimeout(resolve, 100));

        const element = scorecardRef.current;
        const opt = {
            margin: 0,
            filename: `Scorecard_${match.teamA?.name || 'TeamA'}_vs_${match.teamB?.name || 'TeamB'}.pdf`,
            image: { type: 'jpeg', quality: 1 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                letterRendering: true,
                scrollX: 0,
                scrollY: 0,
                windowWidth: 794
            },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        element.classList.add('generating-pdf');

        try {
            await html2pdf().set(opt).from(element).save();
        } finally {
            element.classList.remove('generating-pdf');
            setIsGeneratingPDF(false);
        }
    }
};
