import React, { useState, useEffect } from 'react';
import { teamsDB, matchesDB, playersDB } from '../utils/db';
import { Button, Input } from '../components/Common';
import { generateId } from '../utils/utils';
import { usePlayerMap } from '../hooks/usePlayers';

const createEmptyQuickTeam = () => ({
    name: '',
    playersText: ''
});

const getManualPlayerNames = (value) =>
    value
        .split(/\r?\n|,/)
        .map(name => name.trim())
        .filter(Boolean);

const buildNewPlayerRecord = (name) => ({
    id: generateId(),
    name,
    isVerified: false,
    ownerUid: null,
    createdAt: Date.now(),
    stats: {
        batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
        bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
    },
    badges: []
});

export const MatchSetup = ({ onStartMatch, onNavigate, initialData }) => {
    const [teams, setTeams] = useState([]);
    const [setupMode, setSetupMode] = useState(initialData?.team1?.id && initialData?.team2?.id ? 'saved' : 'quick');
    const [selectedTeamA, setSelectedTeamA] = useState(initialData?.team1?.id || '');
    const [selectedTeamB, setSelectedTeamB] = useState(initialData?.team2?.id || '');
    const [quickTeamA, setQuickTeamA] = useState(() => ({
        name: initialData?.team1?.name || '',
        playersText: ''
    }));
    const [quickTeamB, setQuickTeamB] = useState(() => ({
        name: initialData?.team2?.name || '',
        playersText: ''
    }));
    const [selectedStriker, setSelectedStriker] = useState('');
    const [selectedNonStriker, setSelectedNonStriker] = useState('');
    const [tossWinner, setTossWinner] = useState('');
    const [tossDecision, setTossDecision] = useState('');
    const [overs, setOvers] = useState(initialData?.overs || 20);
    const [oversError, setOversError] = useState('');
    const [venue, setVenue] = useState('');
    const [startingMatch, setStartingMatch] = useState(false);
    const { resolvePlayers } = usePlayerMap();

    useEffect(() => {
        teamsDB.getAll().then(allTeams => {
            setTeams(allTeams || []);
        });
    }, []);

    useEffect(() => {
        setSelectedStriker('');
        setSelectedNonStriker('');
        setTossWinner('');
        setTossDecision('');
    }, [setupMode, selectedTeamA, selectedTeamB, quickTeamA.name, quickTeamA.playersText, quickTeamB.name, quickTeamB.playersText]);

    const getResolvedPlayers = (team) => resolvePlayers(team?.players);
    const savedTeamA = teams.find(t => t.id === selectedTeamA);
    const savedTeamB = teams.find(t => t.id === selectedTeamB);

    const quickPlayersA = getManualPlayerNames(quickTeamA.playersText);
    const quickPlayersB = getManualPlayerNames(quickTeamB.playersText);

    const quickTeamAData = {
        id: 'quick-team-a',
        name: quickTeamA.name.trim() || 'Team A',
        players: quickPlayersA.map((name, index) => ({
            id: `quick-a-${index}`,
            name,
            role: 'player'
        }))
    };

    const quickTeamBData = {
        id: 'quick-team-b',
        name: quickTeamB.name.trim() || 'Team B',
        players: quickPlayersB.map((name, index) => ({
            id: `quick-b-${index}`,
            name,
            role: 'player'
        }))
    };

    const teamA = setupMode === 'saved' ? savedTeamA : quickTeamAData;
    const teamB = setupMode === 'saved' ? savedTeamB : quickTeamBData;

    const getBattingTeam = () => {
        if (!tossWinner || !tossDecision) return teamA;
        if (tossDecision === 'Bat') {
            return tossWinner === teamA?.id ? teamA : teamB;
        }
        return tossWinner === teamA?.id ? teamB : teamA;
    };

    const battingTeam = getBattingTeam();
    const bowlingTeam = battingTeam?.id === teamA?.id ? teamB : teamA;
    const battingPlayers = setupMode === 'saved' ? getResolvedPlayers(battingTeam) : (battingTeam?.players || []);
    const bowlingPlayers = setupMode === 'saved' ? getResolvedPlayers(bowlingTeam) : (bowlingTeam?.players || []);

    const validateQuickTeams = () => {
        const nameA = quickTeamA.name.trim();
        const nameB = quickTeamB.name.trim();

        if (!nameA || !nameB) {
            alert("Please enter both team names.");
            return false;
        }
        if (nameA.toLowerCase() === nameB.toLowerCase()) {
            alert("Please enter two different team names.");
            return false;
        }
        if (quickPlayersA.length < 2 || quickPlayersB.length < 2) {
            alert("Each quick team needs at least 2 players.");
            return false;
        }
        return true;
    };

    const buildQuickTeamRecords = async () => {
        const createPlayersForTeam = async (teamName, playerNames) => {
            const savedPlayers = [];
            for (const name of playerNames) {
                const newPlayer = buildNewPlayerRecord(name);
                await playersDB.save(newPlayer);
                savedPlayers.push({ id: newPlayer.id, name: newPlayer.name, role: 'player' });
            }

            return {
                id: generateId(),
                name: teamName.trim(),
                logoUrl: '',
                color: 'var(--primary)',
                ownerUid: null,
                isTemporary: true,
                players: savedPlayers
            };
        };

        const persistedTeamA = await createPlayersForTeam(quickTeamA.name, quickPlayersA);
        const persistedTeamB = await createPlayersForTeam(quickTeamB.name, quickPlayersB);
        return { persistedTeamA, persistedTeamB };
    };

    const handleStart = async () => {
        if (setupMode === 'saved') {
            if (!selectedTeamA || !selectedTeamB || selectedTeamA === selectedTeamB) {
                alert("Please select two different teams.");
                return;
            }
        } else if (!validateQuickTeams()) {
            return;
        }

        const numericOvers = parseInt(overs, 10);
        if (isNaN(numericOvers) || numericOvers < 1 || numericOvers > 50) {
            alert("Invalid overs. Match must be between 1 and 50 overs.");
            return;
        }

        if (!selectedStriker || !selectedNonStriker || selectedStriker === selectedNonStriker) {
            alert("Please select two different opening batsmen.");
            return;
        }

        if (!teamA || (teamA.players || []).length < 2) {
            alert(`Validation Failure: ${teamA?.name || 'Team A'} must have at least 2 players.`);
            return;
        }
        if (!teamB || (teamB.players || []).length < 2) {
            alert(`Validation Failure: ${teamB?.name || 'Team B'} must have at least 2 players.`);
            return;
        }

        setStartingMatch(true);
        try {
            let finalTeamA = teamA;
            let finalTeamB = teamB;

            if (setupMode === 'quick') {
                const quickTeams = await buildQuickTeamRecords();
                finalTeamA = quickTeams.persistedTeamA;
                finalTeamB = quickTeams.persistedTeamB;
            }

            const finalBattingTeam = (() => {
                if (!tossWinner || !tossDecision) return finalTeamA;
                if (tossDecision === 'Bat') {
                    return tossWinner === teamA.id ? finalTeamA : finalTeamB;
                }
                return tossWinner === teamA.id ? finalTeamB : finalTeamA;
            })();
            const finalBowlingTeam = finalBattingTeam.id === finalTeamA.id ? finalTeamB : finalTeamA;
            const finalBattingPlayersList = setupMode === 'saved' ? getResolvedPlayers(finalBattingTeam) : finalBattingTeam.players;
            const finalBowlingPlayersList = setupMode === 'saved' ? getResolvedPlayers(finalBowlingTeam) : finalBowlingTeam.players;

            const finalBattingPlayers = finalBattingPlayersList.map(player => ({
                id: player.id || player,
                name: player.name || 'Unknown'
            }));
            const finalBowlingPlayers = finalBowlingPlayersList.map(player => ({
                id: player.id || player,
                name: player.name || 'Unknown'
            }));

            const strikerId = setupMode === 'quick'
                ? finalBattingPlayers.find(p => p.name === selectedStriker)?.id
                : selectedStriker;
            const nonStrikerId = setupMode === 'quick'
                ? finalBattingPlayers.find(p => p.name === selectedNonStriker)?.id
                : selectedNonStriker;

            const match = {
                id: generateId(),
                teamA: finalTeamA,
                teamB: finalTeamB,
                tossWinnerTeamId: tossWinner ? (tossWinner === teamA.id ? finalTeamA.id : finalTeamB.id) : '',
                tossDecision,
                oversPerInnings: Math.max(1, Math.min(50, numericOvers)),
                venue,
                tournamentId: initialData?.tournamentId || null,
                fixtureId: initialData?.fixtureId || null,
                stage: initialData?.stage || 'LEAGUE',
                ownerUid: initialData?.ownerUid || null,
                isPublic: initialData?.isPublic ?? true,
                date: Date.now(),
                status: 'LIVE',
                currentInningsIndex: 0,
                innings: [
                    {
                        battingTeamId: finalBattingTeam.id,
                        bowlingTeamId: finalBowlingTeam.id,
                        totalRuns: 0,
                        totalWickets: 0,
                        totalBalls: 0,
                        balls: [],
                        battingStats: finalBattingPlayers.map(p => ({ id: p.id, name: p.name, runs: 0, balls: 0, fours: 0, sixes: 0, dismissed: false })),
                        bowlingStats: finalBowlingPlayers.map(p => ({ id: p.id, name: p.name, overs: 0, maidens: 0, runs: 0, wickets: 0 })),
                        strikerId,
                        nonStrikerId,
                        currentBowlerId: null,
                        lastWicketScore: 0,
                        ballsAtLastWicket: 0
                    }
                ]
            };

            await matchesDB.save(match);
            const { trackEvent, ANALYTICS_EVENTS } = await import('../utils/analytics');
            trackEvent(ANALYTICS_EVENTS.MATCH_STARTED, {
                teamA: finalTeamA.name,
                teamB: finalTeamB.name,
                overs: match.oversPerInnings,
                mode: setupMode
            });
            onStartMatch(match);
        } finally {
            setStartingMatch(false);
        }
    };

    const renderSavedTeamPicker = () => (
        <>
            <div className="match-setup-field">
                <label className="match-setup-label">Select Team A</label>
                <select
                    className="match-setup-select"
                    value={selectedTeamA}
                    onChange={(e) => setSelectedTeamA(e.target.value)}
                >
                    <option value="">Choose Team...</option>
                    {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
            </div>

            <div className="match-setup-field">
                <label className="match-setup-label">Select Team B</label>
                <select
                    className="match-setup-select"
                    value={selectedTeamB}
                    onChange={(e) => setSelectedTeamB(e.target.value)}
                >
                    <option value="">Choose Team...</option>
                    {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
            </div>
        </>
    );

    const renderQuickTeamEditor = (label, state, setState, hint) => (
        <div className="match-setup-quick-card">
            <div className="match-setup-quick-header">
                <h3 className="match-setup-quick-title">{label} Squad</h3>
            </div>
            <Input
                label={`${label} Name`}
                value={state.name}
                onChange={(e) => setState(prev => ({ ...prev, name: e.target.value }))}
                placeholder={hint}
            />
            <div className="input-group match-setup-textarea-group" style={{ marginBottom: 0 }}>
                <label className="match-setup-label">
                    Players
                </label>
                <textarea
                    className="match-setup-textarea"
                    value={state.playersText}
                    onChange={(e) => setState(prev => ({ ...prev, playersText: e.target.value }))}
                    placeholder={"One player per line or comma separated\nPlayer 1\nPlayer 2\nPlayer 3"}
                />
                <p className="match-setup-helper">
                    Minimum 2 players. These teams are used only for this match.
                </p>
            </div>
        </div>
    );

    return (
        <div className="match-setup">
            <h2 className="match-setup-title">
                New Match
            </h2>
            <div className="glass-card match-setup-card">
                <div className="match-setup-mode-switch">
                    <button
                        type="button"
                        onClick={() => setSetupMode('quick')}
                        className={`match-setup-mode-btn ${setupMode === 'quick' ? 'active' : ''}`}
                    >
                        Quick Match
                    </button>
                    <button
                        type="button"
                        onClick={() => setSetupMode('saved')}
                        className={`match-setup-mode-btn ${setupMode === 'saved' ? 'active' : ''}`}
                    >
                        Saved Teams
                    </button>
                </div>

                {setupMode === 'saved' ? renderSavedTeamPicker() : (
                    <div className="match-setup-quick-grid">
                        {renderQuickTeamEditor('Team A', quickTeamA, setQuickTeamA, 'Enter Team A name')}
                        {renderQuickTeamEditor('Team B', quickTeamB, setQuickTeamB, 'Enter Team B name')}
                    </div>
                )}

                {setupMode === 'saved' && teams.length < 2 && (
                    <div className="match-setup-notice">
                        <div className="match-setup-notice-text">You need 2 saved teams for this mode.</div>
                        <div className="match-setup-notice-actions">
                            <Button variant="secondary" onClick={() => onNavigate('teams')}>Add Teams</Button>
                            <Button onClick={() => setSetupMode('quick')}>Use Quick Match</Button>
                        </div>
                    </div>
                )}

                <Input
                    label="Overs (1-50)"
                    type="number"
                    min="1"
                    max="50"
                    step="1"
                    value={overs}
                    onWheel={(e) => e.target.blur()}
                    onChange={(e) => {
                        const val = e.target.value;
                        setOvers(val);
                        const num = parseInt(val, 10);
                        if (val === '') setOversError('Overs is required');
                        else if (isNaN(num)) setOversError('Please enter a valid number');
                        else if (num < 1) setOversError('Minimum 1 over required');
                        else if (num > 50) setOversError('Maximum 50 overs allowed');
                        else if (val.includes('.')) setOversError('Overs must be a whole number');
                        else setOversError('');
                    }}
                />
                {oversError && <p style={{ color: 'var(--error)', fontSize: '0.8rem', marginTop: '-0.8rem', marginBottom: '1rem' }}>{oversError}</p>}

                {teamA && teamB && (teamA.players || []).length > 0 && (teamB.players || []).length > 0 && (
                    <div className="match-setup-panel match-setup-panel-toss">
                        <h4 className="match-setup-panel-title">Toss</h4>
                        <div className="match-setup-field">
                            <label className="match-setup-label">Toss Winner</label>
                            <div className="match-setup-two-col">
                                <Button
                                    type="button"
                                    variant={tossWinner === teamA.id ? 'primary' : 'secondary'}
                                    onClick={() => setTossWinner(teamA.id)}
                                    className="match-setup-mini-btn"
                                >
                                    {teamA.name}
                                </Button>
                                <Button
                                    type="button"
                                    variant={tossWinner === teamB.id ? 'primary' : 'secondary'}
                                    onClick={() => setTossWinner(teamB.id)}
                                    className="match-setup-mini-btn"
                                >
                                    {teamB.name}
                                </Button>
                            </div>
                        </div>
                        <div className="match-setup-field">
                            <label className="match-setup-label">Decision</label>
                            <div className="match-setup-two-col">
                                <Button
                                    type="button"
                                    variant={tossDecision === 'Bat' ? 'primary' : 'secondary'}
                                    onClick={() => setTossDecision('Bat')}
                                    className="match-setup-mini-btn"
                                >
                                    Bat
                                </Button>
                                <Button
                                    type="button"
                                    variant={tossDecision === 'Bowl' ? 'primary' : 'secondary'}
                                    onClick={() => setTossDecision('Bowl')}
                                    className="match-setup-mini-btn"
                                >
                                    Bowl
                                </Button>
                            </div>
                        </div>
                    </div>
                )}

                {teamA && teamB && battingPlayers.length >= 2 && (
                    <div className="match-setup-panel">
                        <h4 className="match-setup-panel-title">
                            Select Opening Pair ({battingTeam?.name})
                        </h4>
                        <div className="match-setup-field">
                            <label className="match-setup-label">Striker</label>
                            <select
                                className="match-setup-select"
                                value={selectedStriker}
                                onChange={(e) => setSelectedStriker(e.target.value)}
                            >
                                <option value="">Select Striker...</option>
                                {battingPlayers.map(p => (
                                    <option key={p.id} value={setupMode === 'quick' ? p.name : p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>
                        <div className="match-setup-field">
                            <label className="match-setup-label">Non-Striker</label>
                            <select
                                className="match-setup-select"
                                value={selectedNonStriker}
                                onChange={(e) => setSelectedNonStriker(e.target.value)}
                            >
                                <option value="">Select Non-Striker...</option>
                                {battingPlayers.map(p => (
                                    <option key={p.id} value={setupMode === 'quick' ? p.name : p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                )}

                <Input
                    label="Venue (Optional)"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="e.g. Lords, London"
                />

                <Button
                    onClick={handleStart}
                    disabled={startingMatch || (setupMode === 'saved' && teams.length < 2)}
                    className="match-setup-start-btn"
                >
                    {startingMatch ? 'Starting Match...' : 'Start Match'}
                </Button>
            </div>
        </div>
    );
};
