import React, { useState, useEffect } from 'react';
import { teamsDB, matchesDB } from '../utils/db';
import { Button, Card, Input, EmptyState } from '../components/Common';
import { generateId } from '../utils/utils';
import { usePlayerMap } from '../hooks/usePlayers';


export const MatchSetup = ({ onStartMatch, onNavigate, initialData }) => {
    const [teams, setTeams] = useState([]);
    const [selectedTeamA, setSelectedTeamA] = useState(initialData?.team1?.id || '');
    const [selectedTeamB, setSelectedTeamB] = useState(initialData?.team2?.id || '');
    const [selectedStriker, setSelectedStriker] = useState('');
    const [selectedNonStriker, setSelectedNonStriker] = useState('');
    const [tossWinner, setTossWinner] = useState(''); // teamId
    const [tossDecision, setTossDecision] = useState(''); // 'Bat' or 'Bowl'
    const [overs, setOvers] = useState(initialData?.overs || 20);
    const [oversError, setOversError] = useState('');



    const [venue, setVenue] = useState('');
    const { playerMap, resolvePlayers, loading: playersLoading } = usePlayerMap();

    useEffect(() => {
        teamsDB.getAll().then(allTeams => {
            console.log("[MatchSetup] Loaded teams:", allTeams);
            setTeams(allTeams || []);
        });
    }, []);

    // Helper to get resolved players for a team
    const getResolvedPlayers = (team) => resolvePlayers(team?.players);

    const teamA = teams.find(t => t.id === selectedTeamA);
    const teamB = teams.find(t => t.id === selectedTeamB);

    // Dynamic Batting Team Logic
    const getBattingTeam = () => {
        if (!tossWinner || !tossDecision) return teamA;
        if (tossDecision === 'Bat') {
            return tossWinner === selectedTeamA ? teamA : teamB;
        } else {
            return tossWinner === selectedTeamA ? teamB : teamA;
        }
    };

    const battingTeam = getBattingTeam();
    const bowlingTeam = battingTeam?.id === teamA?.id ? teamB : teamA;

    const battingPlayers = getResolvedPlayers(battingTeam);
    const bowlingPlayers = getResolvedPlayers(bowlingTeam);

    const handleStart = async () => {
        if (!selectedTeamA || !selectedTeamB || selectedTeamA === selectedTeamB) {
            alert("Please select two different teams.");
            return;
        }

        const numericOvers = parseInt(overs);
        if (isNaN(numericOvers) || numericOvers < 1 || numericOvers > 50) {
            alert("Invalid overs. Match must be between 1 and 50 overs.");
            return;
        }


        /* Toss is optional, defaults to Team A batting */

        if (!selectedStriker || !selectedNonStriker || selectedStriker === selectedNonStriker) {
            alert("Please select two different opening batsmen.");
            return;
        }


        if (!teamA || teamA.players.length < 2) {
            alert(`Validation Failure: ${teamA?.name || 'Team A'} must have at least 2 players.`);
            return;
        }
        if (!teamB || teamB.players.length < 2) {
            alert(`Validation Failure: ${teamB?.name || 'Team B'} must have at least 2 players.`);
            return;
        }

        const match = {

            id: generateId(),

            teamA,
            teamB,
            tossWinnerTeamId: tossWinner,
            tossDecision: tossDecision,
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
                    battingTeamId: battingTeam.id,
                    bowlingTeamId: bowlingTeam.id,
                    totalRuns: 0,
                    totalWickets: 0,
                    totalBalls: 0,
                    balls: [],
                    battingStats: battingPlayers.map(p => ({ id: p.id, name: p.name, runs: 0, balls: 0, fours: 0, sixes: 0, dismissed: false })),
                    bowlingStats: bowlingPlayers.map(p => ({ id: p.id, name: p.name, overs: 0, maidens: 0, runs: 0, wickets: 0 })),
                    strikerId: selectedStriker,
                    nonStrikerId: selectedNonStriker,
                    currentBowlerId: null,
                    lastWicketScore: 0,
                    ballsAtLastWicket: 0
                }
            ]
        };


        console.log("[MatchSetup] Starting Match:", match);
        await matchesDB.save(match);
        const { trackEvent, ANALYTICS_EVENTS } = await import('../utils/analytics');
        trackEvent(ANALYTICS_EVENTS.MATCH_STARTED, { teamA: teamA.name, teamB: teamB.name, overs: match.oversPerInnings });
        onStartMatch(match);
    };

    if (teams.length < 2) {
        return (
            <EmptyState
                icon="⚠️"
                title="Not enough teams"
                description="You need at least 2 teams to start a match."
            >
                <div style={{ display: 'flex', gap: '10px' }}>
                    <Button variant="secondary" onClick={() => onNavigate('teams')}>Add Teams</Button>
                    <Button onClick={() => onNavigate('teams')}>Manage Teams</Button>
                </div>
            </EmptyState>
        );
    }

    return (
        <div className="match-setup" style={{ animation: 'fadeIn 0.6s ease-out', paddingBottom: '2rem' }}>
            <h2 style={{
                marginBottom: '2rem',
                fontSize: '2.5rem',
                fontFamily: 'var(--neo-font-ui)',
                fontWeight: 800,
                background: 'linear-gradient(135deg, #fff 0%, var(--primary) 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                letterSpacing: '-1px'
            }}>
                New Match
            </h2>
            <div className="glass-card">
                <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem' }}>Select Team A</label>
                    <select
                        value={selectedTeamA}
                        onChange={(e) => setSelectedTeamA(e.target.value)}
                        style={{ width: '100%', padding: '12px', background: 'var(--surface-light)', color: 'white', borderRadius: '8px', border: '1px solid var(--glass-border)' }}
                    >
                        <option value="">Choose Team...</option>
                        {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                </div>

                <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem' }}>Select Team B</label>
                    <select
                        value={selectedTeamB}
                        onChange={(e) => setSelectedTeamB(e.target.value)}
                        style={{ width: '100%', padding: '12px', background: 'var(--surface-light)', color: 'white', borderRadius: '8px', border: '1px solid var(--glass-border)' }}
                    >
                        <option value="">Choose Team...</option>
                        {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                </div>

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
                        const num = parseInt(val);
                        if (val === '') setOversError('Overs is required');
                        else if (isNaN(num)) setOversError('Please enter a valid number');
                        else if (num < 1) setOversError('Minimum 1 over required');
                        else if (num > 50) setOversError('Maximum 50 overs allowed');
                        else if (val.includes('.')) setOversError('Overs must be a whole number');
                        else setOversError('');
                    }}
                />
                {oversError && <p style={{ color: 'var(--error)', fontSize: '0.8rem', marginTop: '-0.8rem', marginBottom: '1rem' }}>{oversError}</p>}

                {selectedTeamA && selectedTeamB && (
                    <div style={{ marginTop: '2rem', padding: '20px', background: 'rgba(13, 148, 136, 0.05)', borderRadius: '16px', border: '1px solid rgba(13, 148, 136, 0.1)' }}>
                        <h4 style={{ marginBottom: '1.2rem', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '1px', fontSize: '0.8rem' }}>Toss</h4>
                        <div style={{ marginBottom: '1rem' }}>
                            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.6rem' }}>Toss Winner</label>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                <Button
                                    type="button"
                                    variant={tossWinner === selectedTeamA ? 'primary' : 'secondary'}
                                    onClick={() => setTossWinner(selectedTeamA)}
                                    style={{ padding: '10px', fontSize: '0.85rem' }}
                                >
                                    {teams.find(t => t.id === selectedTeamA)?.name}
                                </Button>
                                <Button
                                    type="button"
                                    variant={tossWinner === selectedTeamB ? 'primary' : 'secondary'}
                                    onClick={() => setTossWinner(selectedTeamB)}
                                    style={{ padding: '10px', fontSize: '0.85rem' }}
                                >
                                    {teams.find(t => t.id === selectedTeamB)?.name}
                                </Button>
                            </div>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.6rem' }}>Decision</label>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                <Button
                                    type="button"
                                    variant={tossDecision === 'Bat' ? 'primary' : 'secondary'}
                                    onClick={() => setTossDecision('Bat')}
                                    style={{ padding: '10px', fontSize: '0.85rem' }}
                                >
                                    Bat
                                </Button>
                                <Button
                                    type="button"
                                    variant={tossDecision === 'Bowl' ? 'primary' : 'secondary'}
                                    onClick={() => setTossDecision('Bowl')}
                                    style={{ padding: '10px', fontSize: '0.85rem' }}
                                >
                                    Bowl
                                </Button>
                            </div>
                        </div>
                    </div>
                )}

                {selectedTeamA && selectedTeamB && (
                    <div style={{ marginTop: '1.5rem', padding: '20px', background: 'rgba(255,255,255,0.03)', borderRadius: '16px', border: '1px solid var(--glass-border)' }}>
                        <h4 style={{ marginBottom: '1.2rem', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '1px', fontSize: '0.8rem' }}>Select Opening Pair ({battingTeam?.name})</h4>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem' }}>Striker</label>
                            <select
                                value={selectedStriker}
                                onChange={(e) => setSelectedStriker(e.target.value)}
                                style={{ width: '100%', padding: '10px', background: 'var(--surface-light)', color: 'white', borderRadius: '8px', border: '1px solid var(--glass-border)' }}
                            >
                                <option value="">Select Striker...</option>
                                {battingPlayers.map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>
                        <div style={{ marginTop: '1rem' }}>
                            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem' }}>Non-Striker</label>
                            <select
                                value={selectedNonStriker}
                                onChange={(e) => setSelectedNonStriker(e.target.value)}
                                style={{ width: '100%', padding: '10px', background: 'var(--surface-light)', color: 'white', borderRadius: '8px', border: '1px solid var(--glass-border)' }}
                            >
                                <option value="">Select Non-Striker...</option>
                                {battingPlayers.map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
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
                    style={{ width: '100%', marginTop: '1rem', padding: '15px' }}
                >
                    Start Match
                </Button>
            </div>
        </div>
    );
};
