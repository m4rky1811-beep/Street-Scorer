import React, { useState, useEffect } from 'react';
import { tournamentsDB, teamsDB, matchesDB } from '../utils/db';
import { splitTeamsIntoGroups } from '../utils/tournamentUtils';
import { Button, Card, Input, EmptyState, TeamAvatar } from '../components/Common';
import { generateId } from '../utils/utils';
import './Tournaments.css';

export const Tournaments = ({ onSelectTournament }) => {
    const [tournaments, setTournaments] = useState([]);
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [availableTeams, setAvailableTeams] = useState([]);
    const [quickTeamName, setQuickTeamName] = useState('');
    const [isAddingQuickTeam, setIsAddingQuickTeam] = useState(false);
    const [newTournament, setNewTournament] = useState({
        name: '',
        selectedTeamIds: [],
        format: 'LEAGUE',
        numGroups: 2,
        themeColor: '#4f46e5' // Default indigo
    });

    const presetColors = [
        '#4f46e5', '#22c55e', '#ef4444', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'
    ];

    useEffect(() => {
        loadTournaments();
        loadTeams();
    }, []);

    const loadTournaments = async () => {
        const data = await tournamentsDB.getAll();
        setTournaments(data);
    };

    const loadTeams = async () => {
        const data = await teamsDB.getAll();
        setAvailableTeams(data);
    };

    const handleCreate = async (e) => {
        e.preventDefault();
        const minTeams = newTournament.format === 'LEAGUE' ? 2 : (newTournament.numGroups * 2);

        if (!newTournament.name || newTournament.selectedTeamIds.length < minTeams) {
            alert(`Please provide a name and select at least ${minTeams} teams for this format.`);
            return;
        }

        const selectedTeams = availableTeams.filter(t => newTournament.selectedTeamIds.includes(t.id));
        let groups = [];
        if (newTournament.format === 'GROUPS_KNOCKOUT') {
            groups = splitTeamsIntoGroups(selectedTeams, newTournament.numGroups);
        }

        const tournament = {
            id: `tour-${Date.now()}`,
            name: newTournament.name,
            format: newTournament.format,
            teams: selectedTeams,
            groups: groups,
            fixtures: [],
            themeColor: newTournament.themeColor,
            currentStage: newTournament.format === 'LEAGUE' ? 'LEAGUE' : 'GROUP_STAGE',
            isPublic: true,
            createdAt: new Date().toISOString()
        };

        await tournamentsDB.save(tournament);
        setNewTournament({ name: '', selectedTeamIds: [], format: 'LEAGUE', numGroups: 2 });
        setShowCreateForm(false);
        loadTournaments();
    };

    const toggleTeamSelection = (teamId) => {
        setNewTournament(prev => ({
            ...prev,
            selectedTeamIds: prev.selectedTeamIds.includes(teamId)
                ? prev.selectedTeamIds.filter(id => id !== teamId)
                : [...prev.selectedTeamIds, teamId]
        }));
    };

    const handleQuickAddTeam = async () => {
        const name = quickTeamName.trim();
        if (!name) {
            alert("Enter a team name first.");
            return;
        }

        const exists = availableTeams.some(t => t.name?.toLowerCase() === name.toLowerCase());
        if (exists) {
            alert("A team with this name already exists.");
            return;
        }

        setIsAddingQuickTeam(true);
        try {
            const team = {
                id: generateId(),
                name,
                logoUrl: '',
                color: presetColors[Math.floor(Math.random() * presetColors.length)],
                players: [],
                ownerUid: null,
                createdAt: Date.now(),
                updatedAt: Date.now()
            };

            await teamsDB.add(team);
            const updatedTeams = await teamsDB.getAll();
            setAvailableTeams(updatedTeams || []);
            setNewTournament(prev => ({
                ...prev,
                selectedTeamIds: prev.selectedTeamIds.includes(team.id)
                    ? prev.selectedTeamIds
                    : [...prev.selectedTeamIds, team.id]
            }));
            setQuickTeamName('');
        } catch (err) {
            console.error("Quick add team failed:", err);
            alert("Failed to add team.");
        } finally {
            setIsAddingQuickTeam(false);
        }
    };

    return (
        <div className="tournaments-page">
            <div className="section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ margin: 0 }}>Tournaments</h2>
                <Button onClick={() => setShowCreateForm(true)}>+ New Tournament</Button>
            </div>

            {showCreateForm && (
                <div className="modal-overlay">
                    <Card className="modal-content tournament-create-modal">
                        <h3>Create Tournament</h3>
                        <form onSubmit={handleCreate}>
                            <Input
                                label="Tournament Name"
                                value={newTournament.name}
                                onChange={(e) => setNewTournament({ ...newTournament, name: e.target.value })}
                                placeholder="e.g. Summer Cup 2026"
                                required
                            />

                            <div className="form-group" style={{ marginTop: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Format</label>
                                <select
                                    className="form-control custom-textarea"
                                    style={{ padding: '8px' }}
                                    value={newTournament.format}
                                    onChange={(e) => setNewTournament({ ...newTournament, format: e.target.value })}
                                >
                                    <option value="LEAGUE">Round Robin (League)</option>
                                    <option value="GROUPS_KNOCKOUT">Groups + Knockout</option>
                                </select>
                            </div>

                            {newTournament.format === 'GROUPS_KNOCKOUT' && (
                                <div className="form-group" style={{ marginTop: '1rem' }}>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Number of Groups</label>
                                    <select
                                        className="form-control custom-textarea"
                                        style={{ padding: '8px' }}
                                        value={newTournament.numGroups}
                                        onChange={(e) => setNewTournament({ ...newTournament, numGroups: parseInt(e.target.value) })}
                                    >
                                        <option value={2}>2 Groups</option>
                                        <option value={4}>4 Groups</option>
                                    </select>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                                        Teams will be split evenly. Top 2 from each group qualify for Semi-Finals.
                                    </p>
                                </div>
                            )}

                            <div className="form-group" style={{ marginTop: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.8rem', fontSize: '0.9rem' }}>Tournament Theme Color</label>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                    {presetColors.map(c => (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => setNewTournament({ ...newTournament, themeColor: c })}
                                            style={{
                                                width: '32px',
                                                height: '32px',
                                                borderRadius: '8px',
                                                background: c,
                                                border: newTournament.themeColor === c ? '2px solid white' : '2px solid transparent',
                                                cursor: 'pointer',
                                                transition: 'transform 0.2s',
                                                transform: newTournament.themeColor === c ? 'scale(1.1)' : 'scale(1)'
                                            }}
                                        />
                                    ))}
                                </div>
                            </div>


                            <div className="form-group" style={{ marginTop: '1.5rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.8rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                                    Select Teams (Min {newTournament.format === 'LEAGUE' ? 2 : (newTournament.numGroups * 2)})
                                </label>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', marginBottom: '10px' }}>
                                    <input
                                        type="text"
                                        className="form-control custom-textarea"
                                        style={{ padding: '10px' }}
                                        placeholder="Quick add team (e.g. Titans)"
                                        value={quickTeamName}
                                        onChange={(e) => setQuickTeamName(e.target.value)}
                                        disabled={isAddingQuickTeam}
                                    />
                                    <Button
                                        type="button"
                                        onClick={handleQuickAddTeam}
                                        disabled={isAddingQuickTeam}
                                        style={{ minWidth: '120px' }}
                                    >
                                        {isAddingQuickTeam ? 'Adding...' : '+ Add Team'}
                                    </Button>
                                </div>
                                {availableTeams.length === 0 ? (
                                    <div style={{ padding: '20px', textAlign: 'center', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', border: '1px dashed var(--glass-border)' }}>
                                        <p style={{ color: 'var(--text-secondary)', marginBottom: '10px' }}>No teams found.</p>
                                        <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.8rem' }}>Use Quick Add Team above to create one now.</p>
                                    </div>
                                ) : (
                                    <div className="team-selection-grid" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                        {availableTeams.map(team => (
                                            <div
                                                key={team.id}
                                                className={`team-chip ${newTournament.selectedTeamIds.includes(team.id) ? 'selected' : ''}`}
                                                onClick={() => toggleTeamSelection(team.id)}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '6px',
                                                    borderColor: newTournament.selectedTeamIds.includes(team.id) ? (team.color || 'var(--primary)') : 'var(--glass-border)',
                                                    background: newTournament.selectedTeamIds.includes(team.id) ? `${team.color || 'var(--primary)'}22` : 'transparent'
                                                }}
                                            >
                                                <TeamAvatar name={team.name} logoUrl={team.logoUrl} color={team.color} size="24px" fontSize="0.6rem" />
                                                {team.name}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="form-actions" style={{ display: 'flex', gap: '12px', marginTop: '2rem' }}>
                                <Button type="button" variant="secondary" style={{ flex: 1 }} onClick={() => setShowCreateForm(false)}>Cancel</Button>
                                <Button type="submit" style={{ flex: 1 }}>Create Tournament</Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            <div className="tournament-list">
                {tournaments.length === 0 ? (
                    <EmptyState
                        icon="🏆"
                        title="No tournaments yet"
                        description="Create one to start a league!"
                    >
                        <Button onClick={() => setShowCreateForm(true)}>+ New Tournament</Button>
                    </EmptyState>
                ) : (
                    tournaments.map(tournament => (
                        <TournamentCard
                            key={tournament.id}
                            tournament={tournament}
                            onClick={() => onSelectTournament(tournament)}
                            onDelete={async (id) => {
                                if (window.confirm("Delete this tournament?")) {
                                    await tournamentsDB.delete(id);
                                    loadTournaments();
                                }
                            }}
                        />
                    ))
                )}
            </div>
        </div>
    );
};

const TournamentCard = ({ tournament, onClick, onDelete }) => {
    const [stats, setStats] = useState({
        completed: 0,
        live: 0,
        total: tournament.fixtures.length,
        winnerName: null,
        winnerLabel: null
    });

    useEffect(() => {
        const fetchStats = async () => {
            const allMatches = await matchesDB.getAll();
            const tournamentMatches = allMatches.filter(m => m.tournamentId === tournament.id);
            const completed = tournamentMatches.filter(m => m.status === 'COMPLETED').length;
            const live = tournamentMatches.filter(m => m.status === 'LIVE').length;

            let winnerName = null;
            let winnerLabel = null;
            const finalMatch = tournamentMatches.find(m => m.stage === 'FINAL' && m.status === 'COMPLETED');
            if (finalMatch) {
                if (finalMatch.winnerName) {
                    winnerName = finalMatch.winnerName;
                } else if (finalMatch.winnerId && finalMatch.winnerId !== 'TIE' && finalMatch.winnerId !== 'NO_RESULT') {
                    const winningTeam = (tournament.teams || []).find(t => t.id === finalMatch.winnerId);
                    winnerName = winningTeam?.name || null;
                }

                if (!winnerName && finalMatch.winnerId === 'TIE') winnerLabel = 'Match Tied';
                if (!winnerName && finalMatch.winnerId === 'NO_RESULT') winnerLabel = 'No Result';
            }

            setStats({
                completed,
                live,
                total: tournament.fixtures.length,
                winnerName,
                winnerLabel
            });
        };
        fetchStats();
    }, [tournament.id, tournament.fixtures.length, tournament.teams]);

    const progress = (stats.completed / (stats.total || 1)) * 100;

    let statusLabel = 'Upcoming';
    let statusClass = 'status-upcoming';

    if (stats.completed === stats.total && stats.total > 0) {
        statusLabel = 'Completed';
        statusClass = 'status-finished';
    } else if (stats.completed > 0 || stats.live > 0) {
        statusLabel = 'Ongoing';
        statusClass = 'status-live';
    }

    return (
        <Card
            className="clickable"
            onClick={onClick}
            style={{
                marginBottom: '1rem',
                cursor: 'pointer',
                borderLeft: `4px solid ${tournament.themeColor || 'var(--primary)'}`
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                        <h3 style={{ margin: 0 }}>{tournament.name}</h3>
                        <span className={`tournament-status ${statusClass}`}>{statusLabel}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        {tournament.teams.length} Teams • {stats.total} Fixtures • {stats.completed} Completed
                    </p>
                    {statusLabel === 'Completed' && (stats.winnerName || stats.winnerLabel) && (
                        <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: 'var(--success)', fontWeight: 700 }}>
                            Winner: {stats.winnerName || stats.winnerLabel}
                        </p>
                    )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Button
                        variant="secondary"
                        onClick={(e) => {
                            e.stopPropagation();
                            onDelete(tournament.id);
                        }}
                        style={{ padding: '6px', minWidth: '32px', height: '32px', borderRadius: '50%', color: 'var(--error)', background: 'transparent', border: 'none', boxShadow: 'none' }}
                        title="Delete Tournament"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                    </Button>
                    <div style={{ fontSize: '1.2rem', color: 'var(--primary)', opacity: 0.7 }}>→</div>
                </div>
            </div>

            <div className="progress-container">
                <div className="progress-bar" style={{ width: `${progress}%` }}></div>
            </div>
        </Card>
    );
};
