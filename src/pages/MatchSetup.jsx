import React, { useState, useEffect, useRef } from 'react';
import { teamsDB, matchesDB, playersDB, initDB, getScopeEpoch } from '../utils/db';
import { Button, Input } from '../components/Common';
import { generateId } from '../utils/utils';
import { usePlayerMap } from '../hooks/usePlayers';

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

const toDateInputValue = (value) => {
    if (!value) return '';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return localDate.toISOString().slice(0, 10);
};

export const MatchSetup = ({ onStartMatch, onNavigate, initialData, user, userProfile }) => {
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
    const [venue, setVenue] = useState(initialData?.venue || '');
    const [matchDate, setMatchDate] = useState(toDateInputValue(initialData?.date));
    const [startTime, setStartTime] = useState(initialData?.time || '');
    const [ballType, setBallType] = useState(initialData?.ballType || '');
    const matchDateInputRef = useRef(null);
    const startTimeInputRef = useRef(null);
    const isSubmittingRef = useRef(false);
    const [startingMatch, setStartingMatch] = useState(false);
    const [currentStep, setCurrentStep] = useState(0);
    const [stepError, setStepError] = useState('');
    const { resolvePlayers, ensurePlayersLoaded } = usePlayerMap();

    useEffect(() => {
        teamsDB.getAll().then(allTeams => {
            const loadedTeams = allTeams || [];
            setTeams(loadedTeams);
            if (ensurePlayersLoaded && loadedTeams.length > 0) {
                ensurePlayersLoaded(loadedTeams.flatMap(t => t.players || [])).catch(() => { });
            }
        });
    }, [ensurePlayersLoaded]);

    useEffect(() => {
        setSelectedStriker('');
        setSelectedNonStriker('');
        setTossWinner('');
        setTossDecision('');
    }, [setupMode, selectedTeamA, selectedTeamB, quickTeamA.name, quickTeamA.playersText, quickTeamB.name, quickTeamB.playersText]);

    const getResolvedPlayers = (team) => resolvePlayers(team?.players, team?.playerNames);
    const savedTeamA = teams.find(t => t.id === selectedTeamA);
    const savedTeamB = teams.find(t => t.id === selectedTeamB);

    const quickPlayersA = getManualPlayerNames(quickTeamA.playersText);
    const quickPlayersB = getManualPlayerNames(quickTeamB.playersText);

    const openNativePicker = (inputRef) => {
        const input = inputRef.current;
        if (!input) return;
        if (typeof input.showPicker === 'function') input.showPicker();
        else { input.focus(); input.click(); }
    };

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
    // bowlingTeam unused
    const battingPlayers = setupMode === 'saved' ? getResolvedPlayers(battingTeam) : (battingTeam?.players || []);

    useEffect(() => {
        setSelectedStriker('');
        setSelectedNonStriker('');
    }, [battingTeam?.id]);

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

    const buildQuickTeamRecords = async (expectedEpoch) => {
        if (getScopeEpoch() !== expectedEpoch) return null;
        await initDB();
        if (getScopeEpoch() !== expectedEpoch) return null;

        const createPlayersForTeam = async (sidePrefix, teamName, playerNames) => {
            const savedPlayers = [];
            const tempIdMap = {};
            for (const [index, name] of playerNames.entries()) {
                if (getScopeEpoch() !== expectedEpoch) return null;
                const newPlayer = buildNewPlayerRecord(name);
                await playersDB.save(newPlayer);
                if (getScopeEpoch() !== expectedEpoch) return null;
                savedPlayers.push({ id: newPlayer.id, name: newPlayer.name, role: 'player' });
                tempIdMap[`${sidePrefix}-${index}`] = newPlayer.id;
            }

            return {
                team: {
                    id: generateId(),
                    name: teamName.trim(),
                    logoUrl: '',
                    color: 'var(--primary)',
                    ownerUid: null,
                    isTemporary: true,
                    players: savedPlayers
                },
                tempIdMap
            };
        };

        const resA = await createPlayersForTeam('quick-a', quickTeamA.name, quickPlayersA);
        if (!resA || getScopeEpoch() !== expectedEpoch) return null;

        const resB = await createPlayersForTeam('quick-b', quickTeamB.name, quickPlayersB);
        if (!resB || getScopeEpoch() !== expectedEpoch) return null;

        return {
            persistedTeamA: resA.team,
            persistedTeamB: resB.team,
            quickPlayerIdMap: { ...resA.tempIdMap, ...resB.tempIdMap }
        };
    };

    const handleStart = async (scheduleOnly = false) => {
        if (isSubmittingRef.current || startingMatch) return;

        if (setupMode === 'saved') {
            if (!selectedTeamA || !selectedTeamB || selectedTeamA === selectedTeamB) {
                alert("Please select two different teams.");
                return;
            }
        } else if (!validateQuickTeams()) {
            return;
        }

        const numericOvers = Number(overs);
        if (!Number.isSafeInteger(numericOvers) || numericOvers < 1) {
            alert("Please enter a valid whole number of overs (at least 1).");
            return;
        }

        if (!matchDate || !startTime || !venue.trim() || !ballType) {
            alert('Please enter the match date, start time, ground / venue, and ball type.');
            return;
        }

        if (!scheduleOnly && (!selectedStriker || !selectedNonStriker || selectedStriker === selectedNonStriker)) {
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

        const startEpoch = getScopeEpoch();
        isSubmittingRef.current = true;
        setStartingMatch(true);
        try {
            let finalTeamA = teamA;
            let finalTeamB = teamB;
            let quickPlayerIdMap = {};

            if (setupMode === 'quick') {
                const quickTeams = await buildQuickTeamRecords(startEpoch);
                if (!quickTeams || getScopeEpoch() !== startEpoch) {
                    isSubmittingRef.current = false;
                    setStartingMatch(false);
                    return;
                }
                finalTeamA = quickTeams.persistedTeamA;
                finalTeamB = quickTeams.persistedTeamB;
                quickPlayerIdMap = quickTeams.quickPlayerIdMap;
            }

            const scheduledByPlayer = await playersDB.resolveForUser(user, userProfile);
            if (getScopeEpoch() !== startEpoch) {
                isSubmittingRef.current = false;
                setStartingMatch(false);
                return;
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
                ? (quickPlayerIdMap[selectedStriker] || null)
                : selectedStriker;
            const nonStrikerId = setupMode === 'quick'
                ? (quickPlayerIdMap[selectedNonStriker] || null)
                : selectedNonStriker;

            const match = {
                id: generateId(),
                teamA: finalTeamA,
                teamB: finalTeamB,
                tossWinnerTeamId: tossWinner ? (tossWinner === teamA.id ? finalTeamA.id : finalTeamB.id) : '',
                tossDecision,
                oversPerInnings: numericOvers,
                venue,
                matchFormat: initialData?.matchFormat || 'CUSTOM',
                ballType,
                tournamentId: initialData?.tournamentId || null,
                fixtureId: initialData?.fixtureId || null,
                stage: initialData?.stage || 'LEAGUE',
                ownerUid: initialData?.ownerUid || user?.uid || null,
                scheduledByPlayerId: scheduledByPlayer?.id || null,
                isPublic: initialData?.isPublic ?? true,
                date: new Date(`${matchDate}T${startTime}`).getTime(),
                time: startTime,
                status: scheduleOnly ? 'SCHEDULED' : 'LIVE',
                currentInningsIndex: 0,
                innings: scheduleOnly ? [] : [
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

            if (getScopeEpoch() !== startEpoch) {
                isSubmittingRef.current = false;
                setStartingMatch(false);
                return;
            }
            await matchesDB.save(match);
            if (getScopeEpoch() !== startEpoch) {
                isSubmittingRef.current = false;
                setStartingMatch(false);
                return;
            }

            if (scheduleOnly) {
                window.alert('Match scheduled. Find it under Matches > Upcoming.');
                if (onNavigate) onNavigate('history');
            } else {
                const { trackEvent, ANALYTICS_EVENTS } = await import('../utils/analytics');
                trackEvent(ANALYTICS_EVENTS.MATCH_STARTED, {
                    teamA: finalTeamA.name,
                    teamB: finalTeamB.name,
                    overs: match.oversPerInnings,
                    mode: setupMode
                });
                onStartMatch(match);
            }
        } catch (error) {
            console.error('Failed to save match:', error);
            window.alert('Could not save match. Please try again.');
            isSubmittingRef.current = false;
            setStartingMatch(false);
        }
    };

    const renderSavedTeamPicker = (side) => {
        const selectedId = side === 'A' ? selectedTeamA : selectedTeamB;
        const setSelectedId = side === 'A' ? setSelectedTeamA : setSelectedTeamB;
        const resolvedCount = side === 'A'
            ? (savedTeamA ? getResolvedPlayers(savedTeamA).length : 0)
            : (savedTeamB ? getResolvedPlayers(savedTeamB).length : 0);
        return (
            <div className="match-setup-field">
                <label className="match-setup-label" htmlFor={`saved-team-${side}`}>Select Team {side}</label>
                <select
                    id={`saved-team-${side}`}
                    className="match-setup-select"
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                >
                    <option value="">Choose Team...</option>
                    {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {selectedId && (
                    <p className="match-setup-helper">{resolvedCount} players on this roster</p>
                )}
            </div>
        );
    };

    const renderQuickTeamEditor = (label, state, setState, hint) => (
        <div className="match-setup-quick-card">
            <div className="match-setup-quick-header">
                <h3 className="match-setup-quick-title">{label} Squad</h3>
            </div>
            <Input
                label={`${label} Name`}
                id={`quick-team-${label.toLowerCase().replace(' ', '-')}-name`}
                value={state.name}
                onChange={(e) => setState(prev => ({ ...prev, name: e.target.value }))}
                placeholder={hint}
            />
            <div className="input-group match-setup-textarea-group" style={{ marginBottom: 0 }}>
                <label className="match-setup-label" htmlFor={`quick-players-${label.toLowerCase().replace(' ', '-')}`}>
                    Players
                </label>
                <textarea
                    id={`quick-players-${label.toLowerCase().replace(' ', '-')}`}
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

    const validateCurrentStep = () => {
        setStepError('');
        const reject = (message) => {
            setStepError(message);
            return false;
        };
        if (currentStep === 0) {
            if (setupMode === 'quick') {
                if (!quickTeamA.name.trim()) return reject('Enter a name for Team A.');
                if (quickPlayersA.length < 2) return reject('Add at least 2 players to Team A.');
            } else {
                if (!savedTeamA) return reject('Select Team A to continue.');
                if (getResolvedPlayers(savedTeamA).length < 2) return reject('Team A needs at least 2 players.');
            }
        }
        if (currentStep === 1) {
            if (setupMode === 'quick') {
                if (!quickTeamB.name.trim()) return reject('Enter a name for Team B.');
                if (quickTeamB.name.trim().toLowerCase() === quickTeamA.name.trim().toLowerCase()) return reject('Choose a different name for Team B.');
                if (quickPlayersB.length < 2) return reject('Add at least 2 players to Team B.');
            } else {
                if (!savedTeamB) return reject('Select Team B to continue.');
                if (selectedTeamA === selectedTeamB) return reject('Choose two different saved teams.');
                if (getResolvedPlayers(savedTeamB).length < 2) return reject('Team B needs at least 2 players.');
            }
        }
        if (currentStep === 2) {
            const numericOvers = Number(overs);
            if (!Number.isSafeInteger(numericOvers) || numericOvers < 1) {
                setOversError('Please enter a valid whole number of overs (at least 1).');
                return reject('Check the overs value before continuing.');
            }
            setOversError('');
            if (!matchDate) return reject('Choose a match date.');
            if (!startTime) return reject('Choose a start time.');
            if (!venue.trim()) return reject('Enter the ground or venue.');
            if (!ballType) return reject('Select a ball type.');
        }
        if (currentStep === 3) {
            if ((tossWinner && !tossDecision) || (!tossWinner && tossDecision)) {
                return reject('Choose both the toss winner and decision, or leave the toss unselected.');
            }
            if (battingPlayers.length < 2) return reject('The batting team needs at least 2 players.');
            if (selectedStriker && selectedNonStriker && selectedStriker === selectedNonStriker) {
                return reject('Striker and non-striker must be different players.');
            }
        }
        return true;
    };

    const stepTitles = ['Team A', 'Team B', 'Match Settings', 'Toss & Opening Players', 'Review & Start'];
    const stepDescriptions = [
        'Choose a saved side or create a quick match team.',
        'Add the opposition and confirm its roster.',
        'Set overs, date, time, venue, and ball type.',
        'Set the optional toss and choose the opening batters.',
        'Check the details before starting or scheduling your match.'
    ];

    const continueStep = () => {
        if (validateCurrentStep()) setCurrentStep(step => Math.min(step + 1, stepTitles.length - 1));
    };

    const battingRosterLabel = battingTeam?.name || 'Batting team';
    const getSelectedPlayerName = (selection, roster) => roster.find(player => player.id === selection)?.name || 'Not selected';
    const ballTypeLabel = ballType === 'TENNIS' ? 'Tennis Ball' : ballType === 'LEATHER' ? 'Leather Ball' : 'Not selected';

    return (
        <section className="match-setup" aria-labelledby="match-setup-title">
            <h1 className="match-setup-title" id="match-setup-title">
                New Match
            </h1>
            <div className="glass-card match-setup-card match-wizard-card">
                <div className="match-wizard-progress" role="group" aria-label={`Step ${currentStep + 1} of ${stepTitles.length}`}>
                    <div className="match-wizard-progress-copy">
                        <span>STEP {currentStep + 1} OF {stepTitles.length}</span>
                        <strong>{stepTitles[currentStep]}</strong>
                    </div>
                    <div className="match-wizard-progress-track" aria-hidden="true">
                        {stepTitles.map((title, index) => (
                            <span key={title} className={index === currentStep ? 'active' : index < currentStep ? 'complete' : 'upcoming'} />
                        ))}
                    </div>
                    <div className="match-wizard-step-list" aria-hidden="true">
                        {['Team A', 'Team B', 'Settings', 'Toss', 'Review'].map((title, index) => (
                            <span
                                key={title}
                                className={index === currentStep ? 'active' : index < currentStep ? 'complete' : 'upcoming'}
                                aria-current={index === currentStep ? 'step' : undefined}
                            >
                                {title}
                            </span>
                        ))}
                    </div>
                </div>

                <div className="match-wizard-heading">
                    <h2>{stepTitles[currentStep]}</h2>
                    <p>{stepDescriptions[currentStep]}</p>
                </div>

                {currentStep < 2 && (
                    <>
                        {currentStep === 0 && (
                            <div className="match-setup-mode-switch" role="group" aria-label="Team setup mode">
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
                        )}

                        {setupMode === 'saved' ? renderSavedTeamPicker(currentStep === 0 ? 'A' : 'B') : currentStep === 0
                            ? renderQuickTeamEditor('Team A', quickTeamA, setQuickTeamA, 'Enter Team A name')
                            : renderQuickTeamEditor('Team B', quickTeamB, setQuickTeamB, 'Enter Team B name')}

                        {setupMode === 'saved' && teams.length < 2 && (
                            <div className="match-setup-notice">
                                <div className="match-setup-notice-text">You need 2 saved teams for this mode.</div>
                                <div className="match-setup-notice-actions">
                                    <Button variant="secondary" onClick={() => onNavigate('teams')}>Add Teams</Button>
                                    <Button onClick={() => setSetupMode('quick')}>Use Quick Match</Button>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {currentStep === 2 && (
                    <div className="match-wizard-fields">
                        <Input
                            label="Match Overs *"
                            type="number"
                            id="match-overs"
                            min="1"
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
                                else if (!Number.isSafeInteger(num)) setOversError('Enter a whole number of overs');
                                else if (val.includes('.')) setOversError('Overs must be a whole number');
                                else setOversError('');
                            }}
                        />
                        {oversError && <p className="match-wizard-error">{oversError}</p>}

                        <div className="match-setup-field">
                            <label className="match-setup-label" htmlFor="match-date">Match Date <span aria-hidden="true">*</span></label>
                            <div className="match-setup-picker-row">
                                <input ref={matchDateInputRef} id="match-date" className="match-setup-select" type="date" value={matchDate} onChange={e => setMatchDate(e.target.value)} required />
                                <Button type="button" variant="secondary" onClick={() => openNativePicker(matchDateInputRef)}>Choose date</Button>
                            </div>
                        </div>

                        <div className="match-setup-field">
                            <label className="match-setup-label" htmlFor="match-time">Start Time <span aria-hidden="true">*</span></label>
                            <div className="match-setup-picker-row">
                                <input ref={startTimeInputRef} id="match-time" className="match-setup-select" type="time" value={startTime} onChange={e => setStartTime(e.target.value)} required />
                                <Button type="button" variant="secondary" onClick={() => openNativePicker(startTimeInputRef)}>Choose time</Button>
                            </div>
                        </div>

                        <Input
                            label="Ground / Venue *"
                            id="match-venue"
                            value={venue}
                            onChange={(e) => setVenue(e.target.value)}
                            placeholder="e.g. Lords, London"
                        />

                        <div className="match-setup-field">
                            <label className="match-setup-label" htmlFor="match-ball-type">Ball Type <span aria-hidden="true">*</span></label>
                            <select id="match-ball-type" className="match-setup-select" value={ballType} onChange={e => setBallType(e.target.value)} required>
                                <option value="">Select ball type...</option>
                                <option value="TENNIS">Tennis Ball</option>
                                <option value="LEATHER">Leather Ball</option>
                            </select>
                        </div>
                    </div>
                )}

                {currentStep === 3 && (
                    <div className="match-wizard-fields">
                        <div className="match-setup-panel match-setup-panel-toss">
                            <h3 className="match-setup-panel-title">Optional toss</h3>
                            <p className="match-setup-helper">Skip this section if the toss has not been decided. Team A will bat first.</p>
                            <div className="match-setup-field">
                                <label className="match-setup-label">Toss Winner</label>
                                <div className="match-setup-two-col">
                                    <Button
                                        type="button"
                                        variant={tossWinner === teamA?.id ? 'primary' : 'secondary'}
                                        onClick={() => setTossWinner(teamA?.id || '')}
                                        className="match-setup-mini-btn"
                                    >
                                        {teamA?.name || 'Team A'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={tossWinner === teamB?.id ? 'primary' : 'secondary'}
                                        onClick={() => setTossWinner(teamB?.id || '')}
                                        className="match-setup-mini-btn"
                                    >
                                        {teamB?.name || 'Team B'}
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

                        {teamA && teamB && battingPlayers.length >= 2 && (
                            <div className="match-setup-panel">
                                <h3 className="match-setup-panel-title">
                                    Opening batters · {battingRosterLabel}
                                </h3>
                                <div className="match-setup-field">
                                    <label className="match-setup-label" htmlFor="opening-striker">Striker</label>
                                    <select
                                        id="opening-striker"
                                        className="match-setup-select"
                                        value={selectedStriker}
                                        onChange={(e) => setSelectedStriker(e.target.value)}
                                    >
                                        <option value="">Select Striker...</option>
                                        {battingPlayers.map(p => (
                                            <option key={p.id} value={p.id}>{p.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="match-setup-field">
                                    <label className="match-setup-label" htmlFor="opening-non-striker">Non-Striker</label>
                                    <select
                                        id="opening-non-striker"
                                        className="match-setup-select"
                                        value={selectedNonStriker}
                                        onChange={(e) => setSelectedNonStriker(e.target.value)}
                                    >
                                        <option value="">Select Non-Striker...</option>
                                        {battingPlayers.map(p => (
                                            <option key={p.id} value={p.id}>{p.name}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {currentStep === 4 && (
                    <div className="match-wizard-review">
                        {[['Team A', teamA, 0], ['Team B', teamB, 1]].map(([label, team, step]) => (
                            <section className="match-wizard-review-card" key={label}>
                                <div className="match-wizard-review-heading">
                                    <div>
                                        <span>{label}</span>
                                        <strong>{team?.name || 'Not selected'}</strong>
                                    </div>
                                    <Button type="button" variant="secondary" className="match-wizard-edit-btn" onClick={() => { setStepError(''); setCurrentStep(step); }}>Edit</Button>
                                </div>
                                <p>{(setupMode === 'saved' ? getResolvedPlayers(team) : team?.players || []).map(player => player.name).join(' · ') || 'No players added'}</p>
                            </section>
                        ))}
                        <section className="match-wizard-review-card match-wizard-review-settings">
                            <div className="match-wizard-review-heading">
                                <div>
                                    <span>Match settings</span>
                                    <strong>{overs} overs</strong>
                                </div>
                                <Button type="button" variant="secondary" className="match-wizard-edit-btn" onClick={() => { setStepError(''); setCurrentStep(2); }}>Edit</Button>
                            </div>
                            <p>{venue.trim() || 'Venue not set'} · {matchDate}{startTime ? ` ${startTime}` : ''} · {ballTypeLabel}</p>
                        </section>
                        <section className="match-wizard-review-card match-wizard-review-settings">
                            <div className="match-wizard-review-heading">
                                <div>
                                    <span>Toss & opening players</span>
                                    <strong>{tossWinner && tossDecision ? `${tossWinner === teamA?.id ? teamA?.name : teamB?.name} · ${tossDecision}` : 'Not set · Team A bats first'}</strong>
                                </div>
                                <Button type="button" variant="secondary" className="match-wizard-edit-btn" onClick={() => { setStepError(''); setCurrentStep(3); }}>Edit</Button>
                            </div>
                            <p>Striker: {getSelectedPlayerName(selectedStriker, battingPlayers)} · Non-striker: {getSelectedPlayerName(selectedNonStriker, battingPlayers)}</p>
                        </section>
                    </div>
                )}

                {stepError && <p className="match-wizard-error" role="alert">{stepError}</p>}

                <div className="match-wizard-actions">
                    {currentStep > 0 && (
                        <Button type="button" variant="secondary" onClick={() => { setStepError(''); setCurrentStep(step => step - 1); }}>
                            Back
                        </Button>
                    )}
                    {currentStep < stepTitles.length - 1 ? (
                        <Button type="button" onClick={continueStep}>
                            Continue
                        </Button>
                    ) : (
                        <div className="match-wizard-final-actions">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => handleStart(true)}
                                disabled={startingMatch || (setupMode === 'saved' && teams.length < 2)}
                            >
                                {startingMatch ? 'Saving Match...' : 'Schedule Match'}
                            </Button>
                            <Button
                                type="button"
                                onClick={() => handleStart(false)}
                                disabled={startingMatch || (setupMode === 'saved' && teams.length < 2)}
                            >
                                {startingMatch ? 'Saving Match...' : 'Start Match'}
                            </Button>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
};
