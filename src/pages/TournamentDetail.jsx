import React, { useState, useEffect } from 'react';
import { matchesDB, tournamentsDB, teamsDB, groundsDB, playersDB } from '../utils/db';
import { syncTournament, syncMatch, syncTeam, fetchTournamentById, fetchPublicMatches, assertUniqueRegisteredTournamentPlayers, releaseTournamentFixtureLock } from '../utils/syncService';
import { calculatePointsTable, generateKnockoutFixtures, generateRoundRobinFixtures, calculateTournamentLeaderboards } from '../utils/tournamentUtils';
import { Button, Card, EmptyState, TeamAvatar, ConfirmDialog } from '../components/Common';
import { useToast } from '../components/Feedback';
import { TeamForm } from './Teams';
import { usePlayerMap } from '../hooks/usePlayers';
import { formatStageLabel } from '../utils/utils';
import { useBackHandler } from '../utils/backNavigation';
import './Tournaments.css';

const normalizeAreaText = (value) => String(value || '').trim().toLocaleLowerCase();

export const TournamentDetail = ({ tournamentId, user, userProfile, onBack, onStartMatch, onViewScorecard, onViewLiveMatch, onViewPlayer }) => {
    const [tournament, setTournament] = useState(null);
    const isOrganizer = Boolean(user?.uid && tournament?.ownerUid === user.uid);
    const [matches, setMatches] = useState([]);
    const [grounds, setGrounds] = useState([]);
    const [areaCity, setAreaCity] = useState(userProfile?.city || '');
    const [activeTab, setActiveTab] = useState('fixtures');
    const [fixtureSubTab, setFixtureSubTab] = useState('UPCOMING');
    const [showScheduleMenu, setShowScheduleMenu] = useState(false);
    const [showTieResolver, setShowTieResolver] = useState(false);
    const [selectedFixtureForTie, setSelectedFixtureForTie] = useState(null);
    const [showAddFixture, setShowAddFixture] = useState(false);
    const [manualFixture, setManualFixture] = useState({ team1Id: '', team2Id: '', stage: 'GROUP_STAGE', groupName: '', date: '', time: '', venue: '' });
    const [fixtureIdPendingDelete, setFixtureIdPendingDelete] = useState(null);
    const [isDeletingFixture, setIsDeletingFixture] = useState(false);
    const [deleteTournamentOpen, setDeleteTournamentOpen] = useState(false);
    const [isDeletingTournament, setIsDeletingTournament] = useState(false);
    const { showToast } = useToast();
    const [leaderboards, setLeaderboards] = useState({ topScorers: [], topWicketTakers: [], mvp: [], fielders: [] });
    const [leaderboardScope, setLeaderboardScope] = useState('bat');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [showAddTeamModal, setShowAddTeamModal] = useState(false);
    const [editingTeamInTournament, setEditingTeamInTournament] = useState(null);
    const [showEditTeamModal, setShowEditTeamModal] = useState(false);
    const [registryTeams, setRegistryTeams] = useState([]);
    const [selectedTeamForPlayers, setSelectedTeamForPlayers] = useState(null);
    const { playerMap, loading: playersLoading, refreshPlayerMap, resolvePlayers, ensurePlayersLoaded } = usePlayerMap();

    const hasOpenModal = Boolean(
        selectedTeamForPlayers
        || showEditTeamModal
        || showAddTeamModal
        || showAddFixture
        || showTieResolver
        || showScheduleMenu
    );

    useBackHandler(hasOpenModal, () => {
        if (showEditTeamModal) {
            setShowEditTeamModal(false);
            return true;
        }
        if (showAddTeamModal) {
            setShowAddTeamModal(false);
            return true;
        }
        if (selectedTeamForPlayers) {
            setSelectedTeamForPlayers(null);
            return true;
        }
        if (showAddFixture) {
            setShowAddFixture(false);
            return true;
        }
        if (showTieResolver) {
            setShowTieResolver(false);
            return true;
        }
        if (showScheduleMenu) {
            setShowScheduleMenu(false);
            return true;
        }
        return false;
    });

    useEffect(() => {
        loadData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tournamentId, userProfile?.city, userProfile?.mobileNumber]);

    useEffect(() => {
        if (!tournament || playersLoading) return;
        const stats = calculateTournamentLeaderboards(matches, tournament.teams, playerMap);
        setLeaderboards(stats);
    }, [tournament, matches, playerMap, playersLoading]);

    const loadData = async () => {
        try {
            setLoading(true);
            setError(null);
            let tour = await tournamentsDB.getPublicById(tournamentId);
            const [allMatchesLocal, allGrounds, cloudTour, cloudMatches] = await Promise.all([
                matchesDB.getPublicTournamentMatches(),
                groundsDB.getAll(),
                fetchTournamentById(tournamentId),
                fetchPublicMatches()
            ]);

            if (cloudTour && (!tour || !user?.uid || tour.ownerUid !== user.uid || !tour.isDirty)) {
                const cloudTs = new Date(cloudTour.updatedAt || cloudTour.createdAt || 0).getTime();
                const localTs = new Date(tour?.updatedAt || tour?.createdAt || 0).getTime();
                if (!tour || cloudTs >= localTs) {
                    tour = cloudTour;
                }
            }

            if (!tour) {
                setLoading(false);
                return;
            }

            if (Array.isArray(cloudMatches)) {
                await matchesDB.cachePublicMatches(cloudMatches);
            }
            const allMatches = Array.isArray(cloudMatches)
                ? await matchesDB.getPublicTournamentMatches()
                : allMatchesLocal;
            const tournamentMatches = Array.isArray(allMatches) ? allMatches.filter(m => m.tournamentId === tournamentId) : [];
            setGrounds(allGrounds || []);

            let profileCity = userProfile?.city || '';
            if (!profileCity && userProfile?.mobileNumber) {
                const linkedPlayer = await playersDB.getByPhoneNumber(userProfile.mobileNumber);
                profileCity = linkedPlayer?.city || linkedPlayer?.cityName || '';
            }
            setAreaCity(profileCity);

            const stats = calculateTournamentLeaderboards(tournamentMatches, tour.teams, playerMap);

            setTournament(tour);
            setMatches(tournamentMatches);
            setLeaderboards(stats);

            const allTeamRefs = (tour.teams || []).flatMap(t => t?.players || []);
            if (ensurePlayersLoaded && allTeamRefs.length > 0) {
                ensurePlayersLoaded(allTeamRefs).catch(() => { });
            }

            const isCurrentOrganizer = Boolean(user?.uid && tour.ownerUid === user.uid);

            // Keep shared tournaments public without transferring ownership (organizer only).
            if (isCurrentOrganizer) {
                const [allTeams, localPlayers] = await Promise.all([
                    teamsDB.getAll().catch(() => []),
                    playersDB.getAll().catch(() => [])
                ]);
                const teamById = new Map((allTeams || []).map(t => [t.id, t]));
                const knownPlayerNames = {};
                Object.entries(playerMap || {}).forEach(([id, p]) => {
                    const n = p?.fullName || p?.name;
                    if (id && n && !/^unknown(\s+player)?$/i.test(String(n).trim())) knownPlayerNames[id] = n;
                });
                (localPlayers || []).forEach(p => {
                    const n = p?.fullName || p?.name;
                    if (p?.id && n && !/^unknown(\s+player)?$/i.test(String(n).trim())) knownPlayerNames[p.id] = n;
                });
                (allTeams || []).forEach(t => {
                    Object.entries(t?.playerNames || {}).forEach(([id, n]) => {
                        if (id && n && !/^unknown(\s+player)?$/i.test(String(n).trim())) knownPlayerNames[id] = n;
                    });
                });

                const enrichTeamNames = (team) => {
                    if (!team) return { team, changed: false };
                    const stored = teamById.get(team.id);
                    const nextNames = { ...(stored?.playerNames || {}), ...(team.playerNames || {}) };
                    let changed = false;
                    const nextPlayers = (team.players || []).map(ref => {
                        const id = typeof ref === 'string' ? ref : ref?.id || ref?.resolvedPlayer?.id;
                        const refName = typeof ref === 'object' ? (ref?.fullName || ref?.name || ref?.resolvedPlayer?.fullName || ref?.resolvedPlayer?.name) : '';
                        const cleanRef = refName && !/^unknown(\s+player)?$/i.test(String(refName).trim()) ? refName : '';
                        const candidate = cleanRef || nextNames[id] || knownPlayerNames[id] || '';
                        if (id && candidate && !nextNames[id]) {
                            nextNames[id] = candidate;
                            changed = true;
                        }
                        if (id && candidate && (!ref || typeof ref === 'string' || !cleanRef)) {
                            changed = true;
                            return typeof ref === 'object' && ref
                                ? { ...ref, id, name: candidate }
                                : { id, name: candidate, role: 'player' };
                        }
                        return ref;
                    });
                    if (!team.playerNames && Object.keys(nextNames).length > 0) changed = true;
                    return { team: changed ? { ...team, players: nextPlayers, playerNames: nextNames } : team, changed };
                };

                let tourUpdated = false;
                if (tour.isPublic !== true) {
                    tour.isPublic = true;
                    tourUpdated = true;
                }
                const nextTourTeams = (tour.teams || []).map(t => {
                    const res = enrichTeamNames(t);
                    if (res.changed) tourUpdated = true;
                    return res.team;
                });
                if (tourUpdated) {
                    tour = { ...tour, teams: nextTourTeams };
                    setTournament(tour);
                    await tournamentsDB.save(tour).catch(() => { });
                } else {
                    syncTournament(tour).catch(() => { });
                }

                for (const m of tournamentMatches) {
                    let matchUpdated = false;
                    if (!m.ownerUid) {
                        m.ownerUid = tour.ownerUid;
                        matchUpdated = true;
                    }
                    if (m.isPublic !== true) {
                        m.isPublic = true;
                        matchUpdated = true;
                    }
                    const enrichedA = enrichTeamNames(m.teamA);
                    const enrichedB = enrichTeamNames(m.teamB);
                    if (enrichedA.changed) {
                        m.teamA = enrichedA.team;
                        matchUpdated = true;
                    }
                    if (enrichedB.changed) {
                        m.teamB = enrichedB.team;
                        matchUpdated = true;
                    }

                    if (matchUpdated) {
                        await matchesDB.save(m).catch(() => { });
                    } else {
                        syncMatch(m).catch(() => { });
                    }
                }

                setRegistryTeams(allTeams || []);
            } else {
                setRegistryTeams([]);
            }
        } catch (err) {
            console.error("[TournamentDetail] Load failed:", err);
            setError(err.message || "Failed to load tournament data.");
        } finally {
            setLoading(false);
        }
    };

    if (loading) return <div className="loading" style={{ padding: '60px', textAlign: 'center', color: 'var(--primary)' }}>Loading tournament details...</div>;
    if (error) return (
        <div className="error-state" style={{ padding: '60px', textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: '20px' }}>⚠️</div>
            <h2>Something went wrong</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '20px' }}>{error}</p>
            <Button onClick={loadData}>Retry Loading</Button>
            <Button variant="secondary" onClick={onBack} style={{ marginLeft: '10px' }}>Go Back</Button>
        </div>
    );
    if (!tournament) return <div className="error" style={{ textAlign: 'center', padding: '40px' }}>Tournament not found.</div>;

    const isGroupFormat = tournament.format === 'GROUPS_KNOCKOUT';

    // Calculate standings (either global or per group)
    const getStandingsForTeams = (teamList) => {
        const stageFilter = isGroupFormat ? 'GROUP_STAGE' : tournament.format === 'KNOCKOUT' ? 'KNOCKOUT' : 'LEAGUE';
        const relevantMatches = matches.filter(m =>
            m && m.stage === stageFilter &&
            teamList.some(t => t && t.id === m.teamA?.id)
        );
        return calculatePointsTable(relevantMatches, teamList);
    };

    const groupStandings = isGroupFormat
        ? (tournament.groups || []).reduce((acc, group) => {
            if (group && group.name) {
                acc[group.name] = getStandingsForTeams(group.teams || []);
            }
            return acc;
        }, {})
        : { 'Standings': getStandingsForTeams(tournament.teams || []) };

    const getTeamName = (id) => tournament?.teams?.find(t => t.id === id)?.name || 'Unknown Team';

    const handleGenerateKnockouts = async (targetStage = 'SEMI_FINAL') => {
        if (!isOrganizer) return;
        if ((tournament.fixtures || []).some(f => f.stage === targetStage)) return;
        // Check if all group or league matches are done
        const initialStage = isGroupFormat ? 'GROUP_STAGE' : tournament.format === 'KNOCKOUT' ? 'KNOCKOUT' : 'LEAGUE';
        const initialFixtures = tournament.fixtures.filter(f => f.stage === initialStage);
        const completedInitialMatches = matches.filter(m => m.stage === initialStage && m.status === 'COMPLETED');

        if (completedInitialMatches.length < initialFixtures.length || initialFixtures.length === 0) {
            showToast(`Please complete all ${initialStage === 'LEAGUE' ? 'league' : 'group'} matches before generating ${targetStage.replace('_', ' ')}s.`, 'warning');
            return;
        }

        const knockouts = generateKnockoutFixtures(groupStandings, tournament.format, targetStage);
        if (knockouts.length === 0) {
            showToast(`Error generating ${targetStage.replace('_', ' ')}s. Check if you have enough teams/data for this format.`, 'error');
            return;
        }

        const updatedTournament = {
            ...tournament,
            fixtures: [...tournament.fixtures, ...knockouts],
            currentStage: 'KNOCKOUT_STAGE'
        };

        await tournamentsDB.save(updatedTournament);
        setTournament(updatedTournament);
        setActiveTab('fixtures');
    };

    const handleGenerateSemisFromQuarters = async () => {
        if (!isOrganizer) return;
        if ((tournament.fixtures || []).some(f => f.stage === 'SEMI_FINAL')) return;

        const qfFixtures = (tournament.fixtures || []).filter(f => f.stage === 'QUARTER_FINAL');
        if (qfFixtures.length < 4) {
            showToast("All 4 Quarter-Finals are required before generating Semi-Finals.", 'warning');
            return;
        }

        const qfMatches = qfFixtures.map(qf =>
            matches.find(m => m.fixtureId === qf.id && m.status === 'COMPLETED')
        );
        if (qfMatches.some(m => !m)) {
            showToast("Wait for all Quarter-Finals to complete!", 'warning');
            return;
        }

        const winners = qfMatches.map(m => {
            if (m.winnerId === 'TIE') return null;
            return (tournament.teams || []).find(t => t.id === m.winnerId) || null;
        });

        if (winners.some(w => !w)) {
            showToast("One or more Quarter-Finals resulted in a Tie. Please 'Resolve Tie' before generating Semi-Finals.", 'warning');
            return;
        }

        const timestamp = Date.now();
        const semiFixtures = [
            {
                id: `sf1-${timestamp}`,
                team1Id: winners[0].id,
                team2Id: winners[1].id,
                status: 'SCHEDULED',
                matchId: null,
                stage: 'SEMI_FINAL',
                label: 'Semi Final 1 (QF1 Winner vs QF2 Winner)'
            },
            {
                id: `sf2-${timestamp}`,
                team1Id: winners[2].id,
                team2Id: winners[3].id,
                status: 'SCHEDULED',
                matchId: null,
                stage: 'SEMI_FINAL',
                label: 'Semi Final 2 (QF3 Winner vs QF4 Winner)'
            }
        ];

        const updatedTournament = {
            ...tournament,
            fixtures: [...tournament.fixtures, ...semiFixtures]
        };

        await tournamentsDB.save(updatedTournament);
        setTournament(updatedTournament);
        setActiveTab('fixtures');
    };

    const handleGenerateFinal = async () => {
        if (!isOrganizer) return;
        const knockoutMatches = matches.filter(m => m.stage === 'SEMI_FINAL' && m.status === 'COMPLETED');
        if (knockoutMatches.length < 2) {
            showToast("Wait for both Semi-Finals to complete!", 'warning');
            return;
        }

        // Check if final already exists
        if ((tournament.fixtures || []).some(f => f.stage === 'FINAL')) return;

        const finalists = knockoutMatches.map(m => {
            const team = (tournament.teams || []).find(t => t.id === m.winnerId);
            if (!team && m.winnerId === 'TIE') {
                return null;
            }
            return team;
        });

        if (finalists.some(f => !f)) {
            showToast("One or more Semi-Finals resulted in a Tie. Please 'Resolve Tie' before generating the Grand Final.", 'warning');
            return;
        }

        const finalFixture = {
            id: `final-${Date.now()}`,
            team1Id: finalists[0].id,
            team2Id: finalists[1].id,
            status: 'SCHEDULED',
            matchId: null,
            stage: 'FINAL',
            label: 'The GRAND FINAL'
        };

        const updatedTournament = {
            ...tournament,
            fixtures: [...tournament.fixtures, finalFixture]
        };

        await tournamentsDB.save(updatedTournament);
        setTournament(updatedTournament);
    };

    const handleResolveTie = async (fixtureId, winnerId) => {
        if (!isOrganizer) return;
        const match = matches.find(m => m.fixtureId === fixtureId);
        if (!match) return;

        const winner = tournament.teams.find(t => t.id === winnerId);
        const updatedMatch = {
            ...match,
            winnerId: winnerId,
            result: `${winner.name} won via Tie-Break (Super Over/NRR)`
        };

        await matchesDB.save(updatedMatch);
        await loadData();
        setShowTieResolver(false);
        setSelectedFixtureForTie(null);
    };

    const renderStandingsTable = (title, data) => (
        <div key={title} style={{ marginBottom: '2rem' }}>
            {isGroupFormat && <h3 style={{ color: 'var(--primary)', marginBottom: '1rem' }}>{title}</h3>}
            <div className="standings-view" style={{ overflowX: 'auto' }}>
                <table className="pro-table standings-table">
                    <thead>
                        <tr>
                            <th style={{ textAlign: 'left' }}>Team</th>
                            <th>M</th>
                            <th>W</th>
                            <th>L</th>
                            <th>T</th>
                            <th>NRR</th>
                            <th>Pts</th>
                            <th>Form</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.map(row => (
                            <tr key={row.id}>
                                <td className="standings-team-name" style={{ textAlign: 'left', fontWeight: 'bold' }}>{row.name}</td>
                                <td>{row.played}</td>
                                <td>{row.won}</td>
                                <td>{row.lost}</td>
                                <td>{row.tied + row.noResult}</td>
                                <td style={{ color: row.nrr >= 0 ? 'var(--success)' : 'var(--error)' }}>
                                    {row.nrr > 0 ? '+' : ''}{row.nrr.toFixed(3)}
                                </td>
                                <td className="points-cell">{row.points}</td>
                                <td>
                                    <div className="form-dots">
                                        {row.form.map((res, i) => (
                                            <span key={i} className={`form-dot form-${res.toLowerCase()}`} title={res === 'W' ? 'Win' : res === 'L' ? 'Loss' : 'Tie/NR'}>
                                                {res}
                                            </span>
                                        ))}
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );

    const leaderboardScopes = [
        { key: 'bat', label: 'Bat', title: 'Top Run Scorers', subtitle: 'Runs • Innings • Avg • SR', type: 'scorer' },
        { key: 'bowl', label: 'Bowl', title: 'Top Wicket Takers', subtitle: 'Wickets • Matches • Avg • Econ', type: 'wicket' },
        { key: 'field', label: 'Field', title: 'Top Fielders', subtitle: 'Catches · Stumpings · Run Outs · Points', type: 'field' },
        { key: 'mvp', label: 'MVP', title: 'Player of the Series', subtitle: 'MVP score tracks contributions with runs + wickets', type: 'mvp' }
    ];

    const getLeaderboardItems = (scopeKey) => {
        switch (scopeKey) {
            case 'bat':
                return leaderboards.topScorers || [];
            case 'bowl':
                return leaderboards.topWicketTakers || [];
            case 'mvp':
                return leaderboards.mvp || [];
            default:
                return leaderboards.fielders || [];
        }
    };

    const getInitials = (text) => {
        if (!text) return '??';
        const parts = text.trim().split(' ').filter(Boolean);
        if (parts.length === 0) return '??';
        if (parts.every(part => /^\d+$/.test(part))) return 'P';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[1][0]).toUpperCase();
    };

    const safeFixed = (value, decimals = 2) => {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return `${(0).toFixed(decimals)}`;
        return numeric.toFixed(decimals);
    };

    const renderLeaderboardRows = (items, type) => {
        if (type === 'field' && items.length === 0) {
            return (
                <div className="leaderboard-empty">
                    No fielding stats recorded yet. Catches, stumpings, and run outs will appear here.
                </div>
            );
        }
        if (items.length === 0) {
            return (
                <div className="leaderboard-empty">
                    No data available yet.
                </div>
            );
        }

        return items.map((player, idx) => {
            const matches = player.matches || 0;
            const avg = matches > 0 ? (player.runs || 0) / matches : 0;
            const strikeRate = player.ballsFaced ? ((player.runs || 0) / player.ballsFaced) * 100 : 0;
            const oversBowled = (player.ballsBowled || 0) / 6;
            const economy = oversBowled > 0 ? (player.runsConceded || 0) / oversBowled : 0;
            const wicketAvg = matches > 0 ? (player.wickets || 0) / matches : 0;
            const stats = (() => {
                if (type === 'scorer') {
                    return [
                        `Inns: ${matches}`,
                        `Runs: ${player.runs || 0}`,
                        `Avg: ${safeFixed(avg)}`,
                        `SR: ${safeFixed(strikeRate)}`
                    ];
                }
                if (type === 'wicket') {
                    return [
                        `Matches: ${matches}`,
                        `Wkts: ${player.wickets || 0}`,
                        `Avg: ${safeFixed(wicketAvg)}`,
                        `Econ: ${safeFixed(economy)}`
                    ];
                }
                if (type === 'field') {
                    return [
                        `Catches: ${player.catches || 0}`,
                        `Stumpings: ${player.stumpings || 0}`,
                        `Run outs: ${player.runOuts || 0}`,
                        `Points: ${player.fieldingPoints || 0}`
                    ];
                }
                return [
                    `Match${matches === 1 ? '' : 'es'}: ${matches}`,
                    `Runs: ${player.runs || 0}`,
                    `Wkts: ${player.wickets || 0}`
                ];
            })();

            const displayTeam = player.teamName || 'Unknown Team';
            const initials = getInitials(player.name || 'Unknown');
            const rankLabel = (idx + 1).toString().padStart(2, '0');

            return (
                <div className="leaderboard-row" key={`${type}-${player.id}-${idx}`}>
                    <div className="leaderboard-row-left">
                        <div className="leaderboard-avatar">{initials}</div>
                        <div className="leaderboard-row-content">
                            <div className="leaderboard-player-heading">
                                <div className="leaderboard-player-name">{player.name || 'Unknown Player'}</div>
                                <div className="leaderboard-player-team">({displayTeam})</div>
                            </div>
                            <div className="leaderboard-player-meta">
                                {stats.map(stat => (
                                    <span key={stat}>
                                        {stat.includes(': ') ? <><span>{stat.slice(0, stat.indexOf(':') + 1)}</span> <strong>{stat.slice(stat.indexOf(':') + 2)}</strong></> : stat}
                                    </span>
                                ))}
                            </div>
                        </div>
                    </div>
                    <div className="leaderboard-position">{rankLabel}</div>
                </div>
            );
        });
    };

    const activeLeaderboardScope = leaderboardScopes.find(scope => scope.key === leaderboardScope) || leaderboardScopes[0];
    const activeLeaderboardItems = getLeaderboardItems(activeLeaderboardScope.key);

    const isCompleted = tournament.fixtures.length > 0 && matches.length === tournament.fixtures.length && matches.every(m => m.status === 'COMPLETED');

    const handleDeleteFixture = (fixtureId) => {
        if (!isOrganizer) return;
        setFixtureIdPendingDelete(fixtureId);
    };

    const confirmDeleteFixture = async () => {
        if (!isOrganizer || !fixtureIdPendingDelete) return;
        setIsDeletingFixture(true);
        try {
            // 1. Remove fixture from tournament
            const updatedFixtures = tournament.fixtures.filter(f => f.id !== fixtureIdPendingDelete);
            const updatedTournament = {
                ...tournament,
                fixtures: updatedFixtures
            };

            await tournamentsDB.save(updatedTournament);

            // 2. Delete any associated incomplete match records
            // (Completed matches are usually not deletable from here as they have 'completed' class and different UI,
            // but we filter just in case or for started matches)
            const hasCompletedMatch = matches.some(m => m.fixtureId === fixtureIdPendingDelete && m.status === 'COMPLETED');
            const matchesToDelete = matches.filter(m => m.fixtureId === fixtureIdPendingDelete && m.status !== 'COMPLETED');
            for (const m of matchesToDelete) {
                await matchesDB.delete(m.id);
            }
            if (!hasCompletedMatch) {
                await releaseTournamentFixtureLock(tournament.id, fixtureIdPendingDelete);
            }

            setFixtureIdPendingDelete(null);

            // 3. Refresh UI
            await loadData();
        } catch (err) {
            console.error("[TournamentDetail] Delete fixture failed:", err);
            showToast("Failed to delete fixture. Please try again.", 'error');
        } finally {
            setIsDeletingFixture(false);
        }
    };

    const finalMatch = matches.find(m => m.stage === 'FINAL' && m.status === 'COMPLETED');
    const champions = finalMatch ? tournament.teams.find(t => t.id === finalMatch.winnerId) : null;
    const playerOfTheSeries = isCompleted ? (leaderboards.mvp?.[0] || null) : null;

    const fixtureIsInArea = (fixture, associatedMatch) => {
        if (!user || isOrganizer) return true;
        const targetArea = normalizeAreaText(areaCity);
        if (!targetArea) return false;
        const venues = [fixture.venue, associatedMatch?.venue, tournament?.groundLocation, tournament?.venue]
            .map(normalizeAreaText)
            .filter(Boolean);
        return venues.some(venue => {
            const ground = grounds.find(item => normalizeAreaText(item.name) === venue);
            return ground ? normalizeAreaText(ground.city) === targetArea : venue.includes(targetArea);
        });
    };

    const renderFixturesList = (stageFilter) => {
        const allFixturesInStage = tournament.fixtures.filter(f => f.stage === stageFilter);

        // Filter based on sub-tab
        const filteredFixtures = allFixturesInStage.filter(fixture => {
            const associatedMatch = matches.find(m => m.fixtureId === fixture.id);
            if (!fixtureIsInArea(fixture, associatedMatch)) return false;
            if (fixtureSubTab === 'LIVE') return associatedMatch && associatedMatch.status === 'LIVE';
            if (fixtureSubTab === 'PAST') return associatedMatch && associatedMatch.status === 'COMPLETED';
            if (fixtureSubTab === 'UPCOMING') return !associatedMatch || (associatedMatch.status !== 'LIVE' && associatedMatch.status !== 'COMPLETED');
            return true;
        });

        const isInitialStage = (stageFilter === 'GROUP_STAGE' || stageFilter === 'LEAGUE' || stageFilter === 'KNOCKOUT');

        // Label Consolidation: Use "League" for single group, "Group Stage" for multiple groups
        let displayLabel = stageFilter.replace('_', ' ');
        if (isInitialStage) {
            displayLabel = isGroupFormat ? 'GROUP STAGE' : 'LEAGUE';
        }

        // Stage Promotion logic for Fixtures Tab - Based on ALL fixtures in stage
        const renderStagePromotion = () => {
            if (!isOrganizer) return null;
            const hasMatches = allFixturesInStage.length > 0;
            const allFinished = hasMatches && allFixturesInStage.every(f => matches.find(m => m.fixtureId === f.id && m.status === 'COMPLETED'));

            if (!allFinished) return null;

            if (stageFilter === 'LEAGUE' || stageFilter === 'GROUP_STAGE') {
                const hasSF = tournament.fixtures.some(f => f.stage === 'SEMI_FINAL');
                const hasQF = tournament.fixtures.some(f => f.stage === 'QUARTER_FINAL');
                const groupCount = (tournament.groups || []).length;
                const teamCount = (tournament.teams || []).length;
                const canGenerateQF = !hasQF && !hasSF && (isGroupFormat ? groupCount === 4 : teamCount >= 8);
                const canGenerateSF = !hasQF && !hasSF && (isGroupFormat ? groupCount === 2 : teamCount >= 4);

                if (!canGenerateQF && !canGenerateSF) return null;

                return (
                    <div style={{ textAlign: 'center', marginTop: '1.5rem', padding: '20px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                            {stageFilter.replace('_', ' ')} Complete! What's next?
                        </p>
                        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                            {canGenerateQF && <Button size="small" onClick={() => handleGenerateKnockouts('QUARTER_FINAL')}>Generate Quarter-Finals</Button>}
                            {canGenerateSF && <Button size="small" onClick={() => handleGenerateKnockouts('SEMI_FINAL')}>Generate Semi-Finals</Button>}
                        </div>
                    </div>
                );
            }

            if (stageFilter === 'QUARTER_FINAL') {
                const hasSF = tournament.fixtures.some(f => f.stage === 'SEMI_FINAL');
                if (hasSF) return null;

                return (
                    <div style={{ textAlign: 'center', marginTop: '1.5rem', padding: '20px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>Quarter-Finals complete! Ready for the Semi-Finals?</p>
                        <Button onClick={handleGenerateSemisFromQuarters}>Generate Semi-Finals</Button>
                    </div>
                );
            }

            if (stageFilter === 'SEMI_FINAL') {
                const hasFinal = tournament.fixtures.some(f => f.stage === 'FINAL');
                if (hasFinal) return null;

                return (
                    <div style={{ textAlign: 'center', marginTop: '1.5rem', padding: '20px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>Semi-Finals over! Time for the big one.</p>
                        <Button onClick={handleGenerateFinal}>Generate Grand Final</Button>
                    </div>
                );
            }
            return null;
        };

        // Dynamic Visibility: Hide the section if there are no matches AND no promotion available for this tab
        if (filteredFixtures.length === 0) {
            const promotion = renderStagePromotion();
            const hasAnyUpcoming = tournament.fixtures.some(f => {
                const associatedMatch = matches.find(m => m.fixtureId === f.id);
                return !associatedMatch || (associatedMatch.status !== 'LIVE' && associatedMatch.status !== 'COMPLETED');
            });

            // Keep section if promotion is available (essential for "Generate Grand Final" button in UPCOMING)
            if (promotion && fixtureSubTab === 'UPCOMING') {
                return (
                    <div key={stageFilter} style={{ marginBottom: '2rem' }}>
                        {promotion}
                    </div>
                );
            }

            // Support "No matches scheduled yet" empty state only for initial stage in UPCOMING tab if NOTHING is scheduled
            if (isInitialStage && fixtureSubTab === 'UPCOMING' && !hasAnyUpcoming && !champions) {
                // Keep the initial stage header and empty state nudge
            } else {
                return null;
            }
        }

        // Group fixtures by groupName if available
        const grouped = filteredFixtures.reduce((acc, f) => {
            const key = f.groupName || (isGroupFormat ? 'General' : 'League');
            if (!acc[key]) acc[key] = [];
            acc[key].push(f);
            return acc;
        }, {});

        return (
            <div key={stageFilter} style={{ marginBottom: '2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '12px' }}>
                    <h3 style={{ textTransform: 'uppercase', fontSize: '0.85rem', color: 'var(--primary)', margin: 0, letterSpacing: '1px' }}>
                        {displayLabel}
                    </h3>
                </div>

                {filteredFixtures.length === 0 && isInitialStage && fixtureSubTab === 'UPCOMING' && !champions && (
                    <div style={{ padding: '40px 20px', textAlign: 'center', background: 'rgba(255,255,255,0.02)', borderRadius: '16px', border: '1px dashed var(--glass-border)', marginBottom: '2rem' }}>
                        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.9rem' }}>No matches scheduled yet.</p>
                        {isOrganizer && <Button onClick={() => setShowScheduleMenu(true)} style={{ minWidth: '200px', margin: '0 auto' }}>Schedule Matches</Button>}
                    </div>
                )}

                {Object.entries(grouped).map(([groupTitle, groupFixtures]) => {
                    // Sorting for PAST tab: Most recent matches on top
                    const sortedFixtures = (fixtureSubTab === 'PAST')
                        ? [...groupFixtures].sort((a, b) => {
                            const matchA = matches.find(m => m.fixtureId === a.id);
                            const matchB = matches.find(m => m.fixtureId === b.id);
                            const timeA = matchA?.completedAt || matchA?.date || 0;
                            const timeB = matchB?.completedAt || matchB?.date || 0;
                            return timeB - timeA;
                        })
                        : groupFixtures;

                    return (
                        <div key={groupTitle} style={{ marginBottom: '2rem' }}>
                            {isGroupFormat && groupTitle !== 'General' && groupTitle !== 'League' && <h4 style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>{groupTitle}</h4>}
                            {sortedFixtures.map((fixture, index) => {
                                // Robust match finding
                                const completedMatch = matches.find(m =>
                                    m && m.fixtureId === fixture.id &&
                                    m.stage === fixture.stage
                                );
                                return (
                                    <Card
                                        key={fixture.id}
                                        className={completedMatch ? 'fixture-item completed' : 'fixture-item'}
                                        style={{ marginBottom: '1rem', cursor: completedMatch ? 'pointer' : 'default' }}
                                        onClick={() => {
                                            if (!completedMatch) return;
                                            if (completedMatch.status === 'LIVE' && onViewLiveMatch) {
                                                onViewLiveMatch(completedMatch);
                                            } else if (onViewScorecard) {
                                                onViewScorecard(completedMatch);
                                            }
                                        }}
                                    >
                                        <div style={{ width: '100%' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                                <div className="fixture-number">{fixture.label || `Match ${index + 1}`}</div>
                                                {fixture.stage !== 'LEAGUE' && fixture.stage !== 'GROUP_STAGE' && (
                                                    <span className="badge" style={{ background: 'var(--accent)' }}>{formatStageLabel(fixture.stage)}</span>
                                                )}
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <div className="fixture-teams" style={{ display: 'flex', alignItems: 'center', gap: '15px', fontWeight: 'bold' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                        {(() => {
                                                            const team = tournament.teams.find(t => t.id === fixture.team1Id);
                                                            return <TeamAvatar name={team?.name} logoUrl={team?.logoUrl} color={team?.color} size="24px" fontSize="0.6rem" />;
                                                        })()}
                                                        <span style={{ fontSize: '1.1rem' }}>{getTeamName(fixture.team1Id)}</span>
                                                    </div>
                                                    <span className="vs">VS</span>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                        <span style={{ fontSize: '1.1rem' }}>{getTeamName(fixture.team2Id)}</span>
                                                        {(() => {
                                                            const team = tournament.teams.find(t => t.id === fixture.team2Id);
                                                            return <TeamAvatar name={team?.name} logoUrl={team?.logoUrl} color={team?.color} size="24px" fontSize="0.6rem" />;
                                                        })()}
                                                    </div>
                                                </div>
                                                <div style={{ textAlign: 'right' }}>
                                                    {completedMatch ? (
                                                        <div className="fixture-result">
                                                            <span className="winner-label">{completedMatch.result}</span>
                                                            <div className="score-summary">
                                                                {completedMatch.innings?.[0]?.totalRuns || 0}/{completedMatch.innings?.[0]?.totalWickets || 0} •
                                                                {completedMatch.innings?.[1]?.totalRuns || 0}/{completedMatch.innings?.[1]?.totalWickets || 0}
                                                            </div>
                                                            {isOrganizer && completedMatch.winnerId === 'TIE' && (
                                                                <Button
                                                                    variant="secondary"
                                                                    size="small"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setSelectedFixtureForTie(fixture);
                                                                        setShowTieResolver(true);
                                                                    }}
                                                                    style={{ marginTop: '8px', fontSize: '0.7rem', padding: '4px 8px' }}
                                                                >
                                                                    Resolve Tie
                                                                </Button>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                                            {isOrganizer && fixtureSubTab === 'UPCOMING' && (
                                                                <>
                                                                    <Button
                                                                        variant="secondary"
                                                                        onClick={(e) => { e.stopPropagation(); handleDeleteFixture(fixture.id); }}
                                                                        style={{
                                                                            padding: '6px',
                                                                            minWidth: 'auto',
                                                                            background: 'rgba(239, 68, 68, 0.1)',
                                                                            color: '#ef4444',
                                                                            borderColor: 'rgba(239, 68, 68, 0.2)'
                                                                        }}
                                                                        title="Remove Fixture"
                                                                    >
                                                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                                                                    </Button>
                                                                    <Button
                                                                        variant="primary"
                                                                        onClick={() => onStartMatch({
                                                                            team1: tournament.teams.find(t => t.id === fixture.team1Id),
                                                                            team2: tournament.teams.find(t => t.id === fixture.team2Id),
                                                                            tournamentId: tournament.id,
                                                                            fixtureId: fixture.id,
                                                                            stage: fixture.stage,
                                                                            date: fixture.date || tournament.startDate || tournament.date,
                                                                            time: fixture.time || '',
                                                                            ownerUid: tournament.ownerUid,
                                                                            isPublic: true,
                                                                            overs: tournament.matchOvers,
                                                                            venue: tournament.groundName || tournament.groundLocation || tournament.venue,
                                                                            matchFormat: tournament.matchFormat,
                                                                            ballType: tournament.ballType
                                                                        })}
                                                                        style={{ padding: '6px 15px', fontSize: '0.85rem' }}
                                                                    >
                                                                        Start
                                                                    </Button>
                                                                </>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                            {(fixture.date || fixture.time || fixture.venue || tournament.groundLocation || tournament.groundName) && (
                                                <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                                                    {[fixture.date && new Date(fixture.date).toLocaleDateString(), fixture.time, fixture.venue || tournament.groundName, tournament.groundLocation].filter(Boolean).join(' · ')}
                                                </div>
                                            )}
                                        </div>
                                    </Card>
                                );
                            })}
                        </div>
                    );
                })}
                {fixtureSubTab !== 'PAST' && renderStagePromotion()}
            </div>
        );
    };

    const handleAddManualFixture = async () => {
        if (!isOrganizer) return;
        if (!manualFixture.team1Id || !manualFixture.team2Id || manualFixture.team1Id === manualFixture.team2Id) {
            showToast("Select two different teams.", 'warning');
            return;
        }
        if (!manualFixture.date) {
            showToast('Choose a date for this match.', 'warning');
            return;
        }
        if ((tournament.startDate && manualFixture.date < tournament.startDate) || (tournament.endDate && manualFixture.date > tournament.endDate)) {
            showToast('Choose a match date within the tournament dates.', 'warning');
            return;
        }

        const defaultStage = isGroupFormat ? 'GROUP_STAGE' : tournament.format === 'KNOCKOUT' ? 'KNOCKOUT' : 'LEAGUE';
        const newFix = {
            id: `manual-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            team1Id: manualFixture.team1Id,
            team2Id: manualFixture.team2Id,
            status: 'SCHEDULED',
            matchId: null,
            stage: manualFixture.stage || defaultStage,
            groupName: manualFixture.groupName || (isGroupFormat ? (tournament.groups?.[0]?.name || '') : ''),
            date: manualFixture.date || tournament.startDate || null,
            time: manualFixture.time || null,
            venue: manualFixture.venue || tournament.groundName || tournament.groundLocation || tournament.venue || '',
            label: 'Manual Match'
        };

        const updatedTour = { ...tournament, fixtures: [...tournament.fixtures, newFix] };
        await tournamentsDB.save(updatedTour);
        setTournament(updatedTour);
        setShowAddFixture(false);
        setManualFixture({ team1Id: '', team2Id: '', stage: defaultStage, groupName: '', date: '', time: '', venue: '' });
    };

    const handleAutoSchedule = async () => {
        if (!isOrganizer) return;
        let newFixtures = [];
        if (tournament.format === 'LEAGUE') {
            newFixtures = generateRoundRobinFixtures(tournament.teams, 'LEAGUE');
        } else if (tournament.format === 'KNOCKOUT') {
            for (let index = 0; index + 1 < tournament.teams.length; index += 2) {
                newFixtures.push({
                    id: `knockout-${Date.now()}-${index}`,
                    team1Id: tournament.teams[index].id,
                    team2Id: tournament.teams[index + 1].id,
                    status: 'SCHEDULED',
                    matchId: null,
                    stage: 'KNOCKOUT',
                    label: `Knockout Match ${Math.floor(index / 2) + 1}`
                });
            }
        } else {
            tournament.groups.forEach(group => {
                const groupFixtures = generateRoundRobinFixtures(group.teams, 'GROUP_STAGE', group.name);
                newFixtures = [...newFixtures, ...groupFixtures];
            });
        }

        const updatedTour = { ...tournament, fixtures: [...tournament.fixtures, ...newFixtures] };
        await tournamentsDB.save(updatedTour);
        setTournament(updatedTour);
    };

    const handleShare = async () => {
        if (!user && !tournament.ownerUid) {
            showToast("Sign In Required: Live sharing requires you to be signed in so the dashboard can be mirrored to the cloud. Please sign in from Settings first.", 'warning');
            return;
        }

        const shareLink = `${window.location.origin}/v/${tournament.id}`;
        const title = `🏆 ${tournament.name} - Live Dashboard`;
        const text = `🏏 StreetScorer Live Tournament\n\nFollow scores, teams & stats here:`;

        if (navigator.share) {
            try {
                await navigator.share({
                    title: title,
                    text: `${text}\n${shareLink}`,
                    url: shareLink
                });
            } catch (err) {
                if (err.name !== 'AbortError') handleFallbackShare(shareLink, text);
            }
        } else {
            handleFallbackShare(shareLink, text);
        }
    };

    const handleFallbackShare = (link, text) => {
        const message = `${text}\n${link}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
    };

    const handleDeleteTournament = () => {
        if (!isOrganizer) return;
        setDeleteTournamentOpen(true);
    };

    const confirmDeleteTournament = async () => {
        if (!isOrganizer) return;
        setIsDeletingTournament(true);
        try {
            await tournamentsDB.delete(tournament.id);
            setDeleteTournamentOpen(false);
            onBack();
        } finally {
            setIsDeletingTournament(false);
        }
    };

    const handleAddTeamToTournament = async (team) => {
        if (!isOrganizer) return;
        if ((tournament.teams || []).some(t => t.id === team.id)) return;

        const updatedTournament = {
            ...tournament,
            teams: [...tournament.teams, team]
        };

        try {
            const localPlayers = await playersDB.getAll().catch(() => []);
            await assertUniqueRegisteredTournamentPlayers(updatedTournament, localPlayers);

            let syncedOnCloud = false;
            if (updatedTournament.ownerUid) {
                try {
                    syncedOnCloud = await syncTournament(updatedTournament);
                } catch (syncErr) {
                    if (/already registered in this tournament/i.test(syncErr?.message || '')) {
                        showToast('This player is already registered in this tournament.', 'error');
                        return;
                    }
                }
            }

            await tournamentsDB.save({ ...updatedTournament, isDirty: syncedOnCloud ? 0 : 1 }, syncedOnCloud);
            setTournament(updatedTournament);
            setShowAddTeamModal(false);
        } catch (err) {
            showToast(err?.message || 'Could not add team to tournament.', 'error');
        }
    };

    const handleSaveTeamRoster = async (updatedTeam) => {
        if (!isOrganizer) {
            throw new Error('Only the tournament organizer can update tournament teams.');
        }
        if (!updatedTeam?.id) {
            throw new Error('Could not save team roster: missing team data.');
        }

        // 2. Validate tournament-wide player uniqueness before persisting roster update
        const updatedTeams = (tournament.teams || []).map(t => t.id === updatedTeam.id ? updatedTeam : t);
        const updatedGroups = Array.isArray(tournament.groups)
            ? tournament.groups.map(group => ({
                ...group,
                teams: (group.teams || []).map(t => t.id === updatedTeam.id ? updatedTeam : t)
            }))
            : tournament.groups;
        const updatedTournament = {
            ...tournament,
            teams: updatedTeams,
            ...(Array.isArray(updatedGroups) ? { groups: updatedGroups } : {})
        };

        const localPlayers = await playersDB.getAll().catch(() => []);
        await assertUniqueRegisteredTournamentPlayers(updatedTournament, localPlayers);

        let syncedOnCloud = false;
        if (updatedTournament.ownerUid) {
            try {
                syncedOnCloud = await syncTournament(updatedTournament);
            } catch (syncErr) {
                if (/already registered in this tournament/i.test(syncErr?.message || '')) {
                    throw new Error('This player is already registered in this tournament.');
                }
            }
        }

        // 3. Update global registry and tournament snapshot
        await teamsDB.update(updatedTeam);
        syncTeam(updatedTeam).catch(() => { });

        await tournamentsDB.save({ ...updatedTournament, isDirty: syncedOnCloud ? 0 : 1 }, syncedOnCloud);
        setTournament(updatedTournament);
        setRegistryTeams(prev => prev.map(t => t.id === updatedTeam.id ? updatedTeam : t));
        setSelectedTeamForPlayers(prev => (prev?.id === updatedTeam.id ? updatedTeam : prev));

        // 3. Refresh leaderboards (stats use snapshots in memory usually)
        if (refreshPlayerMap) await refreshPlayerMap();
        const stats = calculateTournamentLeaderboards(matches, updatedTeams, playerMap);
        setLeaderboards(stats);

        setShowEditTeamModal(false);
        setEditingTeamInTournament(null);
    };

    const canAddTeams = isOrganizer && (matches || []).length === 0;

    return (
        <div className="tournament-detail">
            <div className="section-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <Button variant="secondary" onClick={onBack} style={{ padding: '8px', minWidth: '40px', height: '40px', borderRadius: '50%', background: 'var(--surface-light)', border: '1px solid var(--glass-border)' }}>←</Button>
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <h2 style={{
                            margin: 0,
                            fontSize: '1.8rem',
                            fontFamily: 'var(--neo-font-ui)',
                            fontWeight: 800,
                            background: 'linear-gradient(135deg, var(--text-primary) 0%, var(--primary) 100%)',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            letterSpacing: '-0.5px',
                            lineHeight: 1.1
                        }}>
                            {tournament.name}
                        </h2>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, marginTop: '4px' }}>
                            {tournament.type === 'LEAGUE_KNOCKOUT' ? 'League + Knockout' : tournament.type === 'KNOCKOUT' ? 'Knockout' : 'League'}
                        </span>
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Button
                        variant="primary"
                        onClick={handleShare}
                        style={{ padding: '0 16px', height: '40px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', background: '#39FF14', color: '#111827', borderColor: '#39FF14' }}
                        title="Share Live Link"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg>
                        <span>Share Live</span>
                    </Button>
                    {isOrganizer && <Button
                        variant="secondary"
                        onClick={handleDeleteTournament}
                        style={{ padding: '8px', minWidth: '40px', height: '40px', borderRadius: '50%', color: 'var(--error)', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)' }}
                        title="Delete Tournament"
                    >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                    </Button>}
                </div>
            </div>

            <div className="tabs">
                {[
                    ['info', 'Info'],
                    ['fixtures', 'Fixtures'],
                    ['teams', 'Teams'],
                    ['standings', 'Standings'],
                    ['leaderboards', 'Leaderboards']
                ].map(([tabKey, tabLabel]) => (
                    <button
                        key={tabKey}
                        type="button"
                        className={`tab-item ${activeTab === tabKey ? 'active' : ''}`}
                        onClick={(event) => {
                            setActiveTab(tabKey);
                            event.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                        }}
                    >
                        {tabLabel}
                    </button>
                ))}
            </div>

            <div className="tab-content">
                {activeTab === 'info' && (
                    <Card style={{ marginBottom: '1.25rem', overflow: 'hidden' }}>
                        {tournament.bannerUrl && <img src={tournament.bannerUrl} alt={`${tournament.name} banner`} style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 10, marginBottom: 12 }} />}
                        {tournament.description && <p style={{ margin: '0 0 16px', color: 'var(--text-secondary)' }}>{tournament.description}</p>}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '14px 18px', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                            {tournament.season && <div><strong>Season</strong><br />{tournament.season}</div>}
                            {tournament.matchFormat && <div><strong>Match format</strong><br />{tournament.matchFormat}{tournament.matchOvers ? ` · ${tournament.matchOvers} overs` : ''}</div>}
                            {tournament.ballType && <div><strong>Ball</strong><br />{tournament.ballType === 'TENNIS' ? 'Tennis Ball' : 'Leather Ball'}</div>}
                            {tournament.groundName && <div><strong>Ground</strong><br />{tournament.groundName}</div>}
                            {tournament.groundLocation && <div><strong>Location</strong><br />{tournament.groundLocation}</div>}
                            {tournament.startDate && <div><strong>Starts</strong><br />{new Date(tournament.startDate).toLocaleDateString()}</div>}
                            {tournament.endDate && <div><strong>Ends</strong><br />{new Date(tournament.endDate).toLocaleDateString()}</div>}
                            {tournament.organizerName && <div><strong>Organizer</strong><br />{tournament.organizerName}</div>}
                            {tournament.organizerContact && <div><strong>Contact</strong><br />{tournament.organizerContact}</div>}
                        </div>
                    </Card>
                )}
                {activeTab === 'standings' && (
                    <>
                        {Object.entries(groupStandings).map(([name, data]) => renderStandingsTable(name, data))}

                        {/* Promotion buttons moved to Bracket tab for better UX, but kept here as fallback */}
                        {isOrganizer && tournament.currentStage !== 'KNOCKOUT_STAGE' && !champions && (
                            <div style={{ textAlign: 'center', marginTop: '2rem' }}>
                                <Button onClick={handleGenerateKnockouts}>Generate Semi-Finals</Button>
                                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '8px' }}>
                                    Available after all initial matches are completed.
                                </p>
                            </div>
                        )}

                        {isOrganizer && tournament.currentStage === 'KNOCKOUT_STAGE' && !champions && !(tournament.fixtures || []).some(f => f.stage === 'FINAL') && (
                            <div style={{ textAlign: 'center', marginTop: '2rem' }}>
                                <Button onClick={handleGenerateFinal}>Generate Grand Final</Button>
                                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '8px' }}>
                                    Available after both Semi-Finals are completed.
                                </p>
                            </div>
                        )}
                    </>
                )}

                {activeTab === 'leaderboards' && (
                    <div style={{ animation: 'fadeIn 0.5s ease-out' }}>
                        <div className="leaderboard-panel">
                            <div className="leaderboard-tabs">
                                {leaderboardScopes.map(scope => (
                                    <button
                                        key={scope.key}
                                        className={`leaderboard-tab ${leaderboardScope === scope.key ? 'active' : ''}`}
                                        onClick={() => setLeaderboardScope(scope.key)}
                                    >
                                        {scope.label}
                                    </button>
                                ))}
                            </div>
                            <div
                                className="glass-card leaderboard-card"
                                style={{ borderTop: '4px solid var(--primary)' }}
                            >
                                <div className="leaderboard-panel-header">
                                    <div>
                                        <h3 className="leaderboard-title">{activeLeaderboardScope.title}</h3>
                                        <p className="leaderboard-subtitle">{activeLeaderboardScope.subtitle}</p>
                                    </div>
                                    <div className="leaderboard-count">
                                        Top {activeLeaderboardItems.length} players
                                    </div>
                                </div>
                                <div className="leaderboard-list">
                                    {renderLeaderboardRows(activeLeaderboardItems, activeLeaderboardScope.type)}
                                </div>
                            </div>
                            {activeLeaderboardScope.key === 'mvp' && (
                                <p className="leaderboard-note">
                                    MVP Score = Runs + (Wickets × 20). Only completed matches included.
                                </p>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'fixtures' && (
                    <div style={{ animation: 'fadeIn 0.4s ease-out' }}>
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: '1.5rem',
                        }}>
                            <div style={{
                                display: 'flex',
                                gap: '8px',
                                background: 'rgba(255,255,255,0.03)',
                                padding: '4px',
                                borderRadius: '10px',
                                width: 'fit-content'
                            }}>
                                {['LIVE', 'UPCOMING', 'PAST'].map(tab => (
                                    <button
                                        key={tab}
                                        onClick={() => setFixtureSubTab(tab)}
                                        style={{
                                            padding: '6px 16px',
                                            borderRadius: '8px',
                                            border: 'none',
                                            fontSize: '0.75rem',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            transition: 'all 0.2s',
                                            background: fixtureSubTab === tab ? 'var(--selected-bg)' : 'transparent',
                                            color: fixtureSubTab === tab ? 'var(--selected-text)' : 'var(--text-secondary)',
                                            boxShadow: fixtureSubTab === tab ? '0 0 12px rgba(21, 128, 61, 0.16)' : 'none'
                                        }}
                                    >
                                        {tab}
                                    </button>
                                ))}
                            </div>

                            {isOrganizer && fixtureSubTab === 'UPCOMING' && !champions && tournament.fixtures.length > 0 && (
                                <Button
                                    variant="secondary"
                                    style={{ fontSize: '0.75rem', padding: '8px 16px' }}
                                    onClick={() => setShowScheduleMenu(true)}
                                >
                                    Schedule Matches
                                </Button>
                            )}
                        </div>

                        {/* Champions Display - Shown in LIVE tab when finished */}
                        {champions && fixtureSubTab === 'LIVE' && (
                            <Card style={{
                                textAlign: 'center',
                                padding: '40px 20px',
                                marginBottom: '2rem',
                                background: `linear-gradient(145deg, rgba(20,20,20,0.8), rgba(40,40,40,0.9))`,
                                border: '2px solid var(--primary)',
                                position: 'relative',
                                overflow: 'hidden',
                                animation: 'fadeIn 0.6s ease-out'
                            }}>
                                <div style={{ position: 'absolute', top: -10, left: -10, opacity: 0.1, pointerEvents: 'none', fontSize: '3rem' }}>🏆</div>
                                <div style={{ position: 'absolute', bottom: -10, right: -10, opacity: 0.1, pointerEvents: 'none', fontSize: '3rem' }}>🏆</div>

                                <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🏁</div>
                                <h2 style={{ margin: 0, fontSize: '1rem', color: 'var(--primary)', letterSpacing: '4px', textTransform: 'uppercase', fontWeight: 800 }}>TOURNAMENT OVER</h2>
                                <div style={{ margin: '20px 0' }}>
                                    <h2 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', letterSpacing: '2px', textTransform: 'uppercase' }}>NEW CHAMPIONS</h2>
                                    <h1 style={{
                                        fontSize: '2.5rem',
                                        margin: '10px 0',
                                        background: 'linear-gradient(to right, #fff, var(--primary), #fff)',
                                        WebkitBackgroundClip: 'text',
                                        WebkitTextFillColor: 'transparent',
                                        fontWeight: 900
                                    }}>
                                        {champions.name}
                                    </h1>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1.5rem', filter: 'drop-shadow(0 0 20px rgba(255,255,255,0.1))' }}>
                                    <TeamAvatar name={champions.name} logoUrl={champions.logoUrl} color={champions.color} size="120px" fontSize="2.5rem" />
                                </div>
                                <p style={{ color: 'var(--text-secondary)', marginTop: '1.5rem', fontSize: '0.9rem' }}>
                                    Congratulations to the winners of {tournament.name}! 🏆
                                </p>
                                {playerOfTheSeries && (
                                    <div style={{
                                        marginTop: '1.5rem',
                                        padding: '16px',
                                        borderRadius: '16px',
                                        border: '1px solid rgba(255,255,255,0.12)',
                                        background: 'rgba(255,255,255,0.04)'
                                    }}>
                                        <div style={{ fontSize: '0.72rem', letterSpacing: '2px', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                                            Player of the Series
                                        </div>
                                        <div style={{ fontSize: '1.25rem', fontWeight: 900 }}>
                                            {playerOfTheSeries.name}
                                        </div>
                                        <div style={{ marginTop: '4px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                                            {playerOfTheSeries.teamName}
                                        </div>
                                        <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'center', gap: '18px', flexWrap: 'wrap' }}>
                                            <span><strong>{playerOfTheSeries.runs}</strong> Runs</span>
                                            <span><strong>{playerOfTheSeries.wickets}</strong> Wickets</span>
                                            <span><strong>{playerOfTheSeries.mvpScore.toFixed(1)}</strong> Impact</span>
                                        </div>
                                    </div>
                                )}
                            </Card>
                        )}

                        {/* Fixtures rendering order based on tab */}
                        {(() => {
                            // Consolidate initial stage rendering
            const initialStage = isGroupFormat ? 'GROUP_STAGE' : tournament.format === 'KNOCKOUT' ? 'KNOCKOUT' : 'LEAGUE';
            const stages = [initialStage, 'KNOCKOUT', 'QUARTER_FINAL', 'SEMI_FINAL', 'FINAL'].filter((stage, index, list) => list.indexOf(stage) === index);

                            // For PAST tab, show most recent stages on top based on completion time
                            let displayStages = [...stages];
                            if (fixtureSubTab === 'PAST') {
                                displayStages.sort((stageA, stageB) => {
                                    const getLatestInStage = (s) => {

                                        const stageMatches = matches.filter(m => s === m.stage);
                                        if (stageMatches.length === 0) return 0;
                                        return Math.max(...stageMatches.map(m => m.completedAt || m.date || 0));
                                    };
                                    return getLatestInStage(stageB) - getLatestInStage(stageA);
                                });
                            }

                            return displayStages.map(stage => renderFixturesList(stage));
                        })()}

                        {(tournament.fixtures || []).length > 0 &&
                            !['GROUP_STAGE', 'LEAGUE', 'KNOCKOUT', 'QUARTER_FINAL', 'SEMI_FINAL', 'FINAL']
                                .some(stage => {
                                    const allInStage = tournament.fixtures.filter(f => f.stage === stage);
                                    return allInStage.some(f => {
                                        const match = matches.find(m => m.fixtureId === f.id);
                                        if (!fixtureIsInArea(f, match)) return false;
                                        if (fixtureSubTab === 'LIVE') return match && match.status === 'LIVE';
                                        if (fixtureSubTab === 'PAST') return match && match.status === 'COMPLETED';
                                        if (fixtureSubTab === 'UPCOMING') return !match || (match.status !== 'LIVE' && match.status !== 'COMPLETED');
                                        return false;
                                    });
                                }) && (
                                <div style={{ padding: '80px 20px', textAlign: 'center', background: 'rgba(15, 23, 42, 0.03)', borderRadius: '20px', border: '1px dashed #cbd5e1' }}>
                                    <div style={{ fontSize: '3rem', marginBottom: '20px' }}>
                                        {fixtureSubTab === 'LIVE' ? (champions ? '🏆' : '🏟️') : fixtureSubTab === 'UPCOMING' ? '📅' : '🏁'}
                                    </div>
                                    <h3 style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                                        {!isOrganizer && user && !normalizeAreaText(areaCity)
                                            ? 'Add your city to your profile to see matches in your area.'
                                            : fixtureSubTab === 'LIVE'
                                            ? (champions ? "The tournament has concluded." : "There is no live match right now.")
                                            : fixtureSubTab === 'UPCOMING'
                                                ? "All matches are scheduled or completed."
                                                : "No matches finished yet."}
                                    </h3>
                                    {isOrganizer && fixtureSubTab === 'UPCOMING' && !champions && tournament.fixtures.length === 0 && (
                                        <Button onClick={() => setShowScheduleMenu(true)} style={{ marginTop: '20px' }}>Schedule Matches</Button>
                                    )}
                                </div>
                            )}
                    </div>
                )}
                {activeTab === 'teams' && (
                    <div style={{ animation: 'fadeIn 0.4s ease-out' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                            <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-secondary)' }}>Participating Teams ({tournament.teams.length})</h3>
                            {canAddTeams && (
                                <Button
                                    variant="primary"
                                    onClick={() => setShowAddTeamModal(true)}
                                    style={{ fontSize: '0.85rem', padding: '8px 16px' }}
                                >
                                    + Add Team
                                </Button>
                            )}
                        </div>

                        {isOrganizer && !canAddTeams && (
                            <div style={{ marginBottom: '1.5rem', padding: '10px 15px', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                ℹ️ Team additions are locked because matches have started or fixtures have been generated.
                            </div>
                        )}

                        <div style={{ display: 'grid', gap: '12px' }}>
                            {tournament.teams.map(team => (
                                <div
                                    key={team.id}
                                    className="glass-card"
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setSelectedTeamForPlayers(team)}
                                    onKeyDown={event => {
                                        if (event.key === 'Enter' || event.key === ' ') {
                                            event.preventDefault();
                                            setSelectedTeamForPlayers(team);
                                        }
                                    }}
                                    style={{ padding: '12px 15px', cursor: 'pointer' }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <TeamAvatar name={team.name} logoUrl={team.logoUrl} color={team.color} size="36px" />
                                        <div style={{ fontWeight: 'bold', fontSize: '1rem' }}>{team.name}</div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                                            {team.players?.length || 0} Players
                                        </div>
                                        {isOrganizer && (
                                            <Button
                                                variant="secondary"
                                                size="small"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    setEditingTeamInTournament(team);
                                                    setShowEditTeamModal(true);
                                                }}
                                                style={{ padding: '6px 14px', fontSize: '0.75rem', background: 'var(--primary)', color: '#ffffff', borderColor: 'var(--primary)' }}
                                            >
                                                Edit
                                            </Button>
                                        )}
                                    </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {selectedTeamForPlayers && (
                <div className="modal-overlay" onClick={() => setSelectedTeamForPlayers(null)}>
                    <Card className="modal-content" style={{ maxWidth: '520px', width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '24px' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                            <div>
                                <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>{selectedTeamForPlayers.name}</h3>
                                <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '4px' }}>Team roster · {selectedTeamForPlayers.players?.length || 0} players</div>
                            </div>
                            <button type="button" aria-label="Close" onClick={() => setSelectedTeamForPlayers(null)} style={{ border: 0, background: 'transparent', color: 'var(--text-secondary)', fontSize: '1.5rem', cursor: 'pointer' }}>×</button>
                        </div>
                        {(() => {
                            const matchPlayerNames = {};
                            (matches || []).forEach(m => {
                                [m?.teamA, m?.teamB].forEach(t => {
                                    if (t?.id === selectedTeamForPlayers.id) {
                                        Object.entries(t?.playerNames || {}).forEach(([id, n]) => {
                                            if (id && n && !/^unknown(\s+player)?$/i.test(String(n).trim())) matchPlayerNames[id] = n;
                                        });
                                        (t?.players || []).forEach(ref => {
                                            const id = typeof ref === 'string' ? ref : ref?.id;
                                            const n = typeof ref === 'object' ? (ref?.fullName || ref?.name) : '';
                                            if (id && n && !/^unknown(\s+player)?$/i.test(String(n).trim())) matchPlayerNames[id] = n;
                                        });
                                    }
                                });
                                (m?.innings || []).forEach(inn => {
                                    [...(inn?.battingStats || []), ...(inn?.bowlingStats || [])].forEach(stat => {
                                        if (stat?.id && stat?.name && !/^unknown(\s+player)?$/i.test(String(stat.name).trim())) {
                                            matchPlayerNames[stat.id] = stat.name;
                                        }
                                    });
                                });
                            });
                            const mergedNames = { ...matchPlayerNames, ...(selectedTeamForPlayers.playerNames || {}) };
                            const resolvedRoster = resolvePlayers(selectedTeamForPlayers.players, mergedNames);
                            return resolvedRoster.length > 0 ? (
                                <div style={{ display: 'grid', gap: '8px' }}>
                                    {resolvedRoster.map((player, index) => (
                                        <button key={player.id || index} type="button" className="glass-card" onClick={() => player.id && onViewPlayer?.(player.id)} style={{ padding: '13px 15px', borderRadius: '12px', textAlign: 'left', color: 'var(--text-primary)', font: 'inherit', fontWeight: 600, cursor: player.id ? 'pointer' : 'default' }} disabled={!player.id}>
                                            {player.fullName || player.name || 'Unknown player'}
                                        </button>
                                    ))}
                                </div>
                            ) : <div style={{ color: 'var(--text-secondary)' }}>No players listed.</div>;
                        })()}
                    </Card>
                </div>
            )}

            {isOrganizer && showScheduleMenu && (
                <div className="modal-overlay" onClick={() => setShowScheduleMenu(false)}>
                    <Card className="modal-content" style={{ maxWidth: '360px' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ textAlign: 'center', marginBottom: '1.5rem' }}>Schedule Options</h3>
                        <div style={{ display: 'grid', gap: '12px' }}>
                            <Button className="btn-block" onClick={() => { setShowScheduleMenu(false); setManualFixture(current => ({ ...current, stage: isGroupFormat ? 'GROUP_STAGE' : tournament.format === 'KNOCKOUT' ? 'KNOCKOUT' : 'LEAGUE', date: current.date || tournament.startDate || '', venue: current.venue || tournament.groundName || tournament.groundLocation || tournament.venue || '' })); setShowAddFixture(true); }}>
                                ✍️ Manual Selection
                            </Button>
                            <Button variant="secondary" className="btn-block" onClick={() => { handleAutoSchedule(); setShowScheduleMenu(false); }}>
                                ⚡ Auto-Generate All
                            </Button>
                            <Button variant="secondary" style={{ marginTop: '8px', background: 'transparent', border: 'none', boxShadow: 'none', minWidth: 'auto' }} onClick={() => setShowScheduleMenu(false)}>
                                Cancel
                            </Button>
                        </div>
                    </Card>
                </div>
            )}

            {isOrganizer && showAddFixture && (
                <div className="modal-overlay" onClick={() => setShowAddFixture(false)}>
                    <Card className="modal-content" style={{ maxWidth: '400px' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ marginBottom: '1.5rem' }}>Schedule a Match</h3>
                        <div style={{ marginBottom: '1.2rem' }}>
                            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.6rem', color: 'var(--text-secondary)' }}>Stage</label>
                            <select
                                className="custom-textarea"
                                style={{ padding: '12px' }}
                                value={manualFixture.stage}
                                onChange={(e) => setManualFixture({ ...manualFixture, stage: e.target.value })}
                            >
                                <option value="GROUP_STAGE">Group Stage</option>
                                <option value="LEAGUE">League</option>
                                <option value="KNOCKOUT">Knockout</option>
                                <option value="QUARTER_FINAL">Quarter Final</option>
                                <option value="SEMI_FINAL">Semi Final</option>
                                <option value="FINAL">Grand Final</option>
                            </select>
                        </div>
                        <div style={{ marginBottom: '1.2rem' }}>
                            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.6rem', color: 'var(--text-secondary)' }}>Team 1</label>
                            <select
                                className="custom-textarea"
                                style={{ padding: '12px' }}
                                value={manualFixture.team1Id}
                                onChange={(e) => setManualFixture({ ...manualFixture, team1Id: e.target.value })}
                            >
                                <option value="">Select Team...</option>
                                {tournament.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                        </div>
                        <div style={{ marginBottom: '1.2rem' }}>
                            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.6rem', color: 'var(--text-secondary)' }}>Team 2</label>
                            <select
                                className="custom-textarea"
                                style={{ padding: '12px' }}
                                value={manualFixture.team2Id}
                                onChange={(e) => setManualFixture({ ...manualFixture, team2Id: e.target.value })}
                            >
                                <option value="">Select Team...</option>
                                {tournament.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: '1.2rem' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.6rem', color: 'var(--text-secondary)' }}>Match Date</label>
                                <input className="custom-textarea" type="date" required value={manualFixture.date || ''} min={tournament.startDate || undefined} max={tournament.endDate || undefined} onChange={e => setManualFixture({ ...manualFixture, date: e.target.value })} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.6rem', color: 'var(--text-secondary)' }}>Start Time</label>
                                <input className="custom-textarea" type="time" value={manualFixture.time || ''} onChange={e => setManualFixture({ ...manualFixture, time: e.target.value })} />
                            </div>
                        </div>
                        <div style={{ marginBottom: '1.2rem' }}>
                            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.6rem', color: 'var(--text-secondary)' }}>Ground / Venue</label>
                            <input className="custom-textarea" type="text" value={manualFixture.venue || ''} placeholder="Ground name or location" onChange={e => setManualFixture({ ...manualFixture, venue: e.target.value })} />
                        </div>
                        {isGroupFormat && manualFixture.stage === 'GROUP_STAGE' && (
                            <div style={{ marginBottom: '1.5rem' }}>
                                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.6rem', color: 'var(--text-secondary)' }}>Group</label>
                                <select
                                    className="custom-textarea"
                                    style={{ padding: '12px' }}
                                    value={manualFixture.groupName}
                                    onChange={(e) => setManualFixture({ ...manualFixture, groupName: e.target.value })}
                                >
                                    <option value="">Select Group...</option>
                                    {(tournament.groups || []).map(g => <option key={g.name} value={g.name}>{g.name}</option>)}
                                </select>
                            </div>
                        )}
                        <div style={{ display: 'flex', gap: '12px', marginTop: '1rem' }}>
                            <Button variant="secondary" style={{ flex: 1 }} onClick={() => setShowAddFixture(false)}>Cancel</Button>
                            <Button style={{ flex: 1 }} onClick={handleAddManualFixture}>Add Match</Button>
                        </div>
                    </Card>
                </div>
            )}
            {isOrganizer && showTieResolver && selectedFixtureForTie && (
                <div className="modal-overlay" onClick={() => setShowTieResolver(false)}>
                    <Card className="modal-content" style={{ maxWidth: '360px' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ textAlign: 'center', marginBottom: '1rem' }}>Resolve Tie</h3>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', textAlign: 'center', marginBottom: '1.5rem' }}>
                            {selectedFixtureForTie.stage.replace('_', ' ')} ended in a draw. Please select which team advances.
                        </p>
                        <div style={{ display: 'grid', gap: '12px' }}>
                            <Button className="btn-block" onClick={() => handleResolveTie(selectedFixtureForTie.id, selectedFixtureForTie.team1Id)}>
                                {getTeamName(selectedFixtureForTie.team1Id)} Wins
                            </Button>
                            <Button className="btn-block" onClick={() => handleResolveTie(selectedFixtureForTie.id, selectedFixtureForTie.team2Id)}>
                                {getTeamName(selectedFixtureForTie.team2Id)} Wins
                            </Button>
                            <Button variant="secondary" onClick={() => setShowTieResolver(false)}>Cancel</Button>
                        </div>
                    </Card>
                </div>
            )}
            {isOrganizer && showAddTeamModal && (
                <div className="modal-overlay" onClick={() => setShowAddTeamModal(false)}>
                    <Card className="modal-content" style={{ maxWidth: '400px', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ marginBottom: '1.2rem', textAlign: 'center' }}>Add Team to {tournament.name}</h3>
                        <div style={{ flex: 1, overflowY: 'auto', marginBottom: '1.5rem', paddingRight: '5px' }}>
                            {registryTeams.filter(t => !tournament.teams.some(tourT => tourT.id === t.id)).length === 0 ? (
                                <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                                    No other teams available in your registry.
                                </div>
                            ) : (
                                <div style={{ display: 'grid', gap: '10px' }}>
                                    {registryTeams
                                        .filter(t => !(tournament.teams || []).some(tourT => tourT.id === t.id))
                                        .map(team => (
                                            <div
                                                key={team.id}
                                                onClick={() => handleAddTeamToTournament(team)}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '12px',
                                                    padding: '10px',
                                                    borderRadius: '10px',
                                                    background: 'rgba(255,255,255,0.03)',
                                                    border: '1px solid var(--glass-border)',
                                                    cursor: 'pointer',
                                                    transition: 'all 0.2s'
                                                }}
                                                className="registry-team-item-hover"
                                            >
                                                <TeamAvatar name={team.name} logoUrl={team.logoUrl} color={team.color} size="32px" fontSize="0.75rem" />
                                                <div style={{ flex: 1 }}>
                                                    <div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>{team.name}</div>
                                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{team.players?.length || 0} Players</div>
                                                </div>
                                                <div style={{ color: 'var(--primary)', fontSize: '1.2rem' }}>+</div>
                                            </div>
                                        ))}
                                </div>
                            )}
                        </div>
                        <Button variant="secondary" onClick={() => setShowAddTeamModal(false)}>Close</Button>
                    </Card>
                </div>
            )}
            {isOrganizer && showEditTeamModal && editingTeamInTournament && (
                <div className="modal-overlay" onClick={() => setShowEditTeamModal(false)}>
                    <Card className="modal-content" style={{ maxWidth: '400px', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ marginBottom: '1.2rem', textAlign: 'center' }}>Edit Team Components</h3>
                        <TeamForm
                            teamToEdit={editingTeamInTournament}
                            onSave={handleSaveTeamRoster}
                            onCancel={() => setShowEditTeamModal(false)}
                        />
                    </Card>
                </div>
            )}

            <ConfirmDialog
                isOpen={Boolean(fixtureIdPendingDelete)}
                title="Remove Fixture"
                message="Are you sure you want to remove this fixture? Any started (but incomplete) match data for this fixture will also be deleted."
                confirmLabel="Remove Fixture"
                variant="destructive"
                isProcessing={isDeletingFixture}
                onCancel={() => setFixtureIdPendingDelete(null)}
                onConfirm={confirmDeleteFixture}
            />

            <ConfirmDialog
                isOpen={deleteTournamentOpen}
                title="Delete Tournament"
                message="Are you sure you want to delete this tournament? All fixtures and stats for this tournament will be lost."
                confirmLabel="Delete Tournament"
                variant="destructive"
                isProcessing={isDeletingTournament}
                onCancel={() => setDeleteTournamentOpen(false)}
                onConfirm={confirmDeleteTournament}
            />
        </div>
    );
};
