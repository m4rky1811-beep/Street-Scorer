import React, { useState, useEffect } from 'react';
import { matchesDB, tournamentsDB, teamsDB } from '../utils/db';
import { syncTournament, syncMatch, syncTeam } from '../utils/syncService';
import { calculatePointsTable, generateKnockoutFixtures, generateRoundRobinFixtures, calculateTournamentLeaderboards } from '../utils/tournamentUtils';
import { Button, Card, EmptyState, TeamAvatar } from '../components/Common';
import { TeamForm } from './Teams';
import { usePlayerMap } from '../hooks/usePlayers';
import './Tournaments.css';

export const TournamentDetail = ({ tournamentId, user, onBack, onStartMatch, onViewScorecard }) => {
    const [tournament, setTournament] = useState(null);
    const [matches, setMatches] = useState([]);
    const [activeTab, setActiveTab] = useState('fixtures');
    const [showScheduleMenu, setShowScheduleMenu] = useState(false);
    const [showTieResolver, setShowTieResolver] = useState(false);
    const [selectedFixtureForTie, setSelectedFixtureForTie] = useState(null);
    const [showAddFixture, setShowAddFixture] = useState(false);
    const [manualFixture, setManualFixture] = useState({ team1Id: '', team2Id: '', stage: 'GROUP_STAGE', groupName: '' });
    const [leaderboards, setLeaderboards] = useState({ topScorers: [], topWicketTakers: [], mvp: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [showAddTeamModal, setShowAddTeamModal] = useState(false);
    const [editingTeamInTournament, setEditingTeamInTournament] = useState(null);
    const [showEditTeamModal, setShowEditTeamModal] = useState(false);
    const [registryTeams, setRegistryTeams] = useState([]);
    const { playerMap, loading: playersLoading, refreshPlayerMap } = usePlayerMap();

    useEffect(() => {
        loadData();
    }, [tournamentId]);

    useEffect(() => {
        if (!tournament || playersLoading) return;
        const stats = calculateTournamentLeaderboards(matches, tournament.teams, playerMap);
        setLeaderboards(stats);
    }, [tournament, matches, playerMap, playersLoading]);

    const loadData = async () => {
        try {
            setLoading(true);
            setError(null);
            const tour = await tournamentsDB.getById(tournamentId);
            if (!tour) {
                setLoading(false);
                return;
            }
            const allMatches = await matchesDB.getAll();
            const tournamentMatches = Array.isArray(allMatches) ? allMatches.filter(m => m.tournamentId === tournamentId) : [];

            const stats = calculateTournamentLeaderboards(tournamentMatches, tour.teams, playerMap);

            setTournament(tour);
            setMatches(tournamentMatches);
            setLeaderboards(stats);

            // Mirror/Ownership Logic
            // If user is logged in but tournament has no owner, assign it now (Implicit Migration)
            if (user && !tour.ownerUid) {
                console.log(`[Sync] Assigning ownership and setting public for tournament: ${tour.id}`);
                tour.ownerUid = user.uid;
                tour.isPublic = true;
                await tournamentsDB.save(tour).catch(() => { });
            } else if (tour.ownerUid) {
                // Ensure existing tournaments also get the public flag during sync
                if (tour.isPublic !== true) {
                    tour.isPublic = true;
                    await tournamentsDB.save(tour).catch(() => { });
                } else {
                    syncTournament(tour).catch(() => { });
                }
            }

            // Also sync associated matches if owned
            if (tour.ownerUid) {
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

                    if (matchUpdated) {
                        await matchesDB.save(m).catch(() => { });
                    } else {
                        syncMatch(m).catch(() => { });
                    }
                }
            }

            // Fetch registry teams for potential additions
            const allTeams = await teamsDB.getAll();
            setRegistryTeams(allTeams || []);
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
        const stageFilter = isGroupFormat ? 'GROUP_STAGE' : 'LEAGUE';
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

    const handleGenerateKnockouts = async () => {
        // Check if all group or league matches are done
        const initialStage = isGroupFormat ? 'GROUP_STAGE' : 'LEAGUE';
        const initialFixtures = tournament.fixtures.filter(f => f.stage === initialStage);
        const completedInitialMatches = matches.filter(m => m.stage === initialStage && m.status === 'COMPLETED');

        if (completedInitialMatches.length < initialFixtures.length || initialFixtures.length === 0) {
            alert(`Please complete all ${initialStage === 'LEAGUE' ? 'league' : 'group'} matches before generating knockouts.`);
            return;
        }

        const knockouts = generateKnockoutFixtures(groupStandings, tournament.format);
        if (knockouts.length === 0) {
            alert("Error generating knockouts. Minimum 4 teams required for League, or 2 groups for Groups format.");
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

    const handleGenerateFinal = async () => {
        const knockoutMatches = matches.filter(m => m.stage === 'SEMI_FINAL' && m.status === 'COMPLETED');
        if (knockoutMatches.length < 2) {
            alert("Wait for both Semi-Finals to complete!");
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
            alert("One or more Semi-Finals resulted in a Tie. Please 'Resolve Tie' before generating the Grand Final.");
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
            {isGroupFormat && <h3 style={{ color: tournament.themeColor || 'var(--primary)', marginBottom: '1rem' }}>{title}</h3>}
            <div className="standings-view" style={{ overflowX: 'auto' }}>
                <table className="pro-table">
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
                                <td style={{ textAlign: 'left', fontWeight: 'bold' }}>{row.name}</td>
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

    const renderLeaderboardTable = (title, items, type) => (
        <div key={title} style={{ marginBottom: '2.5rem' }}>
            <h3 style={{
                fontSize: '0.9rem',
                color: 'var(--primary)',
                marginBottom: '1rem',
                textTransform: 'uppercase',
                letterSpacing: '1px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
            }}>
                {type === 'scorer' ? '🏏' : type === 'wicket' ? '☝️' : '🌟'} {title}
            </h3>
            <div className="glass-card" style={{ borderTop: `4px solid ${tournament.themeColor || 'var(--primary)'}`, padding: 0, overflow: 'hidden' }}>
                <table className="pro-table" style={{ width: '100%', marginBottom: 0 }}>
                    <thead>
                        <tr>
                            <th style={{ textAlign: 'center', width: '40px' }}>#</th>
                            <th style={{ textAlign: 'left' }}>Player</th>
                            <th style={{ textAlign: 'left' }}>Team</th>
                            <th style={{ textAlign: 'center' }}>{type === 'scorer' ? 'Runs' : type === 'wicket' ? 'Wkts' : 'MVP'}</th>
                            {type === 'scorer' && <th style={{ textAlign: 'center' }}>M</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {items.length === 0 ? (
                            <tr>
                                <td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                                    No data available yet
                                </td>
                            </tr>
                        ) : (
                            items.map((p, idx) => (
                                <tr key={p.id}>
                                    <td style={{ textAlign: 'center' }}>
                                        <div style={{
                                            width: '24px',
                                            height: '24px',
                                            borderRadius: '50%',
                                            background: idx === 0 ? 'var(--primary)' : (idx === 1 ? 'silver' : (idx === 2 ? '#cd7f32' : 'rgba(255,255,255,0.05)')),
                                            color: idx < 3 ? 'black' : 'white',
                                            fontSize: '0.75rem',
                                            fontWeight: '900',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            margin: '0 auto'
                                        }}>
                                            {idx + 1}
                                        </div>
                                    </td>
                                    <td style={{ textAlign: 'left', fontWeight: 'bold' }}>{p.name}</td>
                                    <td style={{ textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{p.teamName}</td>
                                    <td style={{ textAlign: 'center', fontWeight: '800', color: idx === 0 ? (tournament.themeColor || 'var(--primary)') : 'white' }}>
                                        {type === 'scorer' ? p.runs : type === 'wicket' ? p.wickets : p.mvpScore.toFixed(0)}
                                    </td>
                                    {type === 'scorer' && <td style={{ textAlign: 'center', fontSize: '0.75rem', opacity: 0.6 }}>{p.matches}</td>}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );

    const isCompleted = tournament.fixtures.length > 0 && matches.length === tournament.fixtures.length && matches.every(m => m.status === 'COMPLETED');

    const handleDeleteFixture = async (fixtureId) => {
        if (!window.confirm("Are you sure you want to remove this fixture? Any started (but incomplete) match data for this fixture will also be deleted.")) return;

        try {
            // 1. Remove fixture from tournament
            const updatedFixtures = tournament.fixtures.filter(f => f.id !== fixtureId);
            const updatedTournament = {
                ...tournament,
                fixtures: updatedFixtures
            };

            await tournamentsDB.save(updatedTournament);

            // 2. Delete any associated incomplete match records
            // (Completed matches are usually not deletable from here as they have 'completed' class and different UI,
            // but we filter just in case or for started matches)
            const matchesToDelete = matches.filter(m => m.fixtureId === fixtureId && m.status !== 'COMPLETED');
            for (const m of matchesToDelete) {
                await matchesDB.delete(m.id);
            }

            // 3. Refresh UI
            await loadData();
        } catch (err) {
            console.error("[TournamentDetail] Delete fixture failed:", err);
            alert("Failed to delete fixture. Please try again.");
        }
    };

    const renderFixturesList = (stageFilter) => {
        const filteredFixtures = tournament.fixtures.filter(f => f.stage === stageFilter);

        // Logic to hide irrelevant stages based on format
        const isApplicable = (stageFilter === 'LEAGUE' && !isGroupFormat) ||
            (stageFilter === 'GROUP_STAGE' && isGroupFormat) ||
            ['SEMI_FINAL', 'FINAL', 'QUARTER_FINAL'].includes(stageFilter);

        // If it's not applicable and empty, hide it completely
        if (!isApplicable && filteredFixtures.length === 0) return null;

        // If it IS applicable but empty, show the "No matches" placeholder (only for initial stages)
        const canSchedule = (stageFilter === 'GROUP_STAGE' || stageFilter === 'LEAGUE') && !isCompleted;
        if (filteredFixtures.length === 0 && !canSchedule) return null;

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
                    <h3 style={{ textTransform: 'uppercase', fontSize: '0.85rem', color: tournament.themeColor || 'var(--primary)', margin: 0, letterSpacing: '1px' }}>
                        {stageFilter.replace('_', ' ')}
                    </h3>
                    {canSchedule && (
                        <Button
                            variant="secondary"
                            style={{ fontSize: '0.75rem', padding: '6px 14px', borderColor: tournament.themeColor }}
                            onClick={() => setShowScheduleMenu(true)}
                        >
                            Schedule Matches
                        </Button>
                    )}
                </div>

                {filteredFixtures.length === 0 && canSchedule && (
                    <div style={{ padding: '40px 20px', textAlign: 'center', background: 'rgba(255,255,255,0.02)', borderRadius: '16px', border: '1px dashed var(--glass-border)', marginBottom: '2rem' }}>
                        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.9rem' }}>No matches scheduled yet.</p>
                        <Button onClick={() => setShowScheduleMenu(true)} style={{ minWidth: '200px', margin: '0 auto' }}>Schedule Matches</Button>
                    </div>
                )}

                {Object.entries(grouped).map(([groupTitle, groupFixtures]) => (
                    <div key={groupTitle} style={{ marginBottom: '2rem' }}>
                        {isGroupFormat && groupTitle !== 'General' && groupTitle !== 'League' && <h4 style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>{groupTitle}</h4>}
                        {groupFixtures.map((fixture, index) => {
                            // Robust match finding
                            const completedMatch = matches.find(m =>
                                m && m.fixtureId === fixture.id &&
                                m.stage === fixture.stage &&
                                (m.teamA?.id === fixture.team1Id || m.teamA?.id === fixture.team2Id ||
                                    m.teamB?.id === fixture.team1Id || m.teamB?.id === fixture.team2Id)
                            );
                            return (
                                <Card
                                    key={fixture.id}
                                    className={completedMatch ? 'fixture-item completed' : 'fixture-item'}
                                    style={{ marginBottom: '1rem', cursor: completedMatch ? 'pointer' : 'default' }}
                                    onClick={() => {
                                        if (completedMatch && onViewScorecard) onViewScorecard(completedMatch);
                                    }}
                                >
                                    <div style={{ width: '100%' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                            <div className="fixture-number">{fixture.label || `Match ${index + 1}`}</div>
                                            {fixture.stage !== 'LEAGUE' && fixture.stage !== 'GROUP_STAGE' && (
                                                <span className="badge" style={{ background: 'var(--accent)' }}>{fixture.stage}</span>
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
                                                        {completedMatch.winnerId === 'TIE' && (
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
                                                        <Button
                                                            variant="secondary"
                                                            onClick={() => handleDeleteFixture(fixture.id)}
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
                                                                ownerUid: tournament.ownerUid,
                                                                isPublic: true
                                                            })}
                                                            style={{ padding: '6px 15px', fontSize: '0.85rem', background: tournament.themeColor }}
                                                        >
                                                            Start
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                ))}
            </div>
        );
    };

    const handleAddManualFixture = async () => {
        if (!manualFixture.team1Id || !manualFixture.team2Id || manualFixture.team1Id === manualFixture.team2Id) {
            alert("Select two different teams.");
            return;
        }

        const newFix = {
            id: `manual-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            team1Id: manualFixture.team1Id,
            team2Id: manualFixture.team2Id,
            status: 'SCHEDULED',
            matchId: null,
            stage: isGroupFormat ? 'GROUP_STAGE' : 'LEAGUE',
            groupName: manualFixture.groupName || (isGroupFormat ? tournament.groups[0]?.name : ''),
            label: 'Manual Match'
        };

        const updatedTour = { ...tournament, fixtures: [...tournament.fixtures, newFix] };
        await tournamentsDB.save(updatedTour);
        setTournament(updatedTour);
        setShowAddFixture(false);
        setManualFixture({ team1Id: '', team2Id: '', stage: 'GROUP_STAGE', groupName: '' });
    };

    const handleAutoSchedule = async () => {
        let newFixtures = [];
        if (tournament.format === 'LEAGUE') {
            newFixtures = generateRoundRobinFixtures(tournament.teams, 'LEAGUE');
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
            alert("⚠️ Sign In Required: Live sharing requires you to be signed in so the dashboard can be mirrored to the cloud. Please sign in from Settings first!");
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

    const handleDeleteTournament = async () => {
        if (window.confirm("Are you sure you want to delete this tournament? All fixtures and stats for this tournament will be lost.")) {
            await tournamentsDB.delete(tournament.id);
            onBack();
        }
    };

    const handleAddTeamToTournament = async (team) => {
        if ((tournament.teams || []).some(t => t.id === team.id)) return;

        const updatedTournament = {
            ...tournament,
            teams: [...tournament.teams, team]
        };

        await tournamentsDB.save(updatedTournament);
        setTournament(updatedTournament);
        setShowAddTeamModal(false);
    };

    const handleSaveTeamRoster = async (updatedTeam) => {
        // 1. Update global registry
        await teamsDB.save(updatedTeam);
        syncTeam(updatedTeam).catch(() => { });

        // 2. Update tournament snapshot
        const updatedTeams = tournament.teams.map(t => t.id === updatedTeam.id ? updatedTeam : t);
        const updatedTournament = { ...tournament, teams: updatedTeams };

        await tournamentsDB.save(updatedTournament);
        setTournament(updatedTournament);

        // 3. Refresh leaderboards (stats use snapshots in memory usually)
        if (refreshPlayerMap) await refreshPlayerMap();
        const stats = calculateTournamentLeaderboards(matches, updatedTeams, playerMap);
        setLeaderboards(stats);

        setShowEditTeamModal(false);
        setEditingTeamInTournament(null);
    };

    const canAddTeams = (matches || []).length === 0;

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
                            background: 'linear-gradient(135deg, #fff 0%, var(--primary) 100%)',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            letterSpacing: '-0.5px',
                            lineHeight: 1.1
                        }}>
                            {tournament.name}
                        </h2>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, marginTop: '4px' }}>{tournament.format.replace('_', ' + ')}</span>
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Button
                        variant="primary"
                        onClick={handleShare}
                        style={{ padding: '0 16px', height: '40px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', background: tournament.themeColor }}
                        title="Share Live Link"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg>
                        <span>Share Live</span>
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={handleDeleteTournament}
                        style={{ padding: '8px', minWidth: '40px', height: '40px', borderRadius: '50%', color: 'var(--error)', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)' }}
                        title="Delete Tournament"
                    >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                    </Button>
                </div>
            </div>

            <div className="tabs">
                <button className={`tab-item ${activeTab === 'fixtures' ? 'active' : ''}`} onClick={() => setActiveTab('fixtures')}>Fixtures</button>
                <button className={`tab-item ${activeTab === 'teams' ? 'active' : ''}`} onClick={() => setActiveTab('teams')}>Teams</button>
                <button className={`tab-item ${activeTab === 'standings' ? 'active' : ''}`} onClick={() => setActiveTab('standings')}>Standings</button>
                <button className={`tab-item ${activeTab === 'leaderboards' ? 'active' : ''}`} onClick={() => setActiveTab('leaderboards')}>Leaderboards</button>
            </div>

            <div className="tab-content">
                {activeTab === 'standings' && (
                    <>
                        {Object.entries(groupStandings).map(([name, data]) => renderStandingsTable(name, data))}

                        {/* Promotion buttons moved to Bracket tab for better UX, but kept here as fallback */}
                        {tournament.currentStage !== 'KNOCKOUT_STAGE' && (
                            <div style={{ textAlign: 'center', marginTop: '2rem' }}>
                                <Button onClick={handleGenerateKnockouts}>Generate Semi-Finals</Button>
                                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '8px' }}>
                                    Available after all initial matches are completed.
                                </p>
                            </div>
                        )}

                        {tournament.currentStage === 'KNOCKOUT_STAGE' && !(tournament.fixtures || []).some(f => f.stage === 'FINAL') && (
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
                        {renderLeaderboardTable('Top Run Scorers', leaderboards.topScorers, 'scorer')}
                        {renderLeaderboardTable('Top Wicket Takers', leaderboards.topWicketTakers, 'wicket')}
                        {renderLeaderboardTable('Tournament MVP', leaderboards.mvp, 'mvp')}
                        <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textAlign: 'center', opacity: 0.5, marginTop: '1rem' }}>
                            MVP Score = Runs + (Wickets × 20). Only completed matches included.
                        </p>
                    </div>
                )}

                {activeTab === 'fixtures' && (
                    <>
                        {renderFixturesList('GROUP_STAGE')}
                        {renderFixturesList('LEAGUE')}
                        {renderFixturesList('SEMI_FINAL')}
                        {renderFixturesList('FINAL')}
                    </>
                )}
                {activeTab === 'teams' && (
                    <div style={{ animation: 'fadeIn 0.4s ease-out' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                            <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-secondary)' }}>Participating Teams ({tournament.teams.length})</h3>
                            {canAddTeams && (
                                <Button
                                    variant="primary"
                                    onClick={() => setShowAddTeamModal(true)}
                                    style={{ fontSize: '0.85rem', padding: '8px 16px', background: tournament.themeColor }}
                                >
                                    + Add Team
                                </Button>
                            )}
                        </div>

                        {!canAddTeams && (
                            <div style={{ marginBottom: '1.5rem', padding: '10px 15px', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                ℹ️ Team additions are locked because matches have started or fixtures have been generated.
                            </div>
                        )}

                        <div style={{ display: 'grid', gap: '12px' }}>
                            {tournament.teams.map(team => (
                                <div key={team.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 15px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <TeamAvatar name={team.name} logoUrl={team.logoUrl} color={team.color} size="36px" />
                                        <div style={{ fontWeight: 'bold', fontSize: '1rem' }}>{team.name}</div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                                            {team.players?.length || 0} Players
                                        </div>
                                        <Button
                                            variant="secondary"
                                            size="small"
                                            onClick={() => {
                                                setEditingTeamInTournament(team);
                                                setShowEditTeamModal(true);
                                            }}
                                            style={{ padding: '6px 14px', fontSize: '0.75rem', background: 'var(--surface-light)' }}
                                        >
                                            Edit
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {showScheduleMenu && (
                <div className="modal-overlay" onClick={() => setShowScheduleMenu(false)}>
                    <Card className="modal-content" style={{ maxWidth: '360px' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ textAlign: 'center', marginBottom: '1.5rem' }}>Schedule Options</h3>
                        <div style={{ display: 'grid', gap: '12px' }}>
                            <Button className="btn-block" onClick={() => { setShowScheduleMenu(false); setShowAddFixture(true); }}>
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

            {showAddFixture && (
                <div className="modal-overlay" onClick={() => setShowAddFixture(false)}>
                    <Card className="modal-content" style={{ maxWidth: '400px' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ marginBottom: '1.5rem' }}>Add Match Manually</h3>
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
                        {isGroupFormat && (
                            <div style={{ marginBottom: '1.5rem' }}>
                                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.6rem', color: 'var(--text-secondary)' }}>Group</label>
                                <select
                                    className="custom-textarea"
                                    style={{ padding: '12px' }}
                                    value={manualFixture.groupName}
                                    onChange={(e) => setManualFixture({ ...manualFixture, groupName: e.target.value })}
                                >
                                    <option value="">Select Group...</option>
                                    {tournament.groups.map(g => <option key={g.name} value={g.name}>{g.name}</option>)}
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
            {showTieResolver && selectedFixtureForTie && (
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
            {showAddTeamModal && (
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
            {showEditTeamModal && editingTeamInTournament && (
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
        </div>
    );
};
