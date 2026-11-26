import React from 'react';
import { useScoreboard } from '../hooks/useScoreboard';
import { Button } from '../components/Common';
import { usePlayerMap } from '../hooks/usePlayers';
import { calculateWinProbability } from '../utils/matchInsights';

const WICKET_OPTIONS = [
    { label: 'Bowled', value: 'BOWLED' },
    { label: 'Caught', value: 'CAUGHT' },
    { label: 'LBW', value: 'LBW' },
    { label: 'Stumped', value: 'STUMPED' },
    { label: 'Run Out', value: 'RUN_OUT' },
    { label: 'Hit Wicket', value: 'HIT_WICKET' },
    { label: 'Obstructing', value: 'OBSTRUCTING_FIELD' }
];

export const ScoringDashboard = ({ initialMatch, onUpdateMatch }) => {
    const { match, addBall, undoLastBall, startSecondInnings, setBatsman, setBowler, swapBatsmen } = useScoreboard(initialMatch, onUpdateMatch);
    const ballsStripRef = React.useRef(null);


    const [batsmanSelector, setBatsmanSelector] = React.useState(null);
    const [bowlerSelector, setBowlerSelector] = React.useState(false);
    const [activeAnimation, setActiveAnimation] = React.useState(null);
    const [pulseScore, setPulseScore] = React.useState(false);
    const [keypadMode, setKeypadMode] = React.useState('STANDARD'); // 'STANDARD', 'WD', 'NB', 'BY', 'LB'
    const [isFreeHit, setIsFreeHit] = React.useState(false);
    const [pendingWicketPrompt, setPendingWicketPrompt] = React.useState(null);
    const [pendingNbPrompt, setPendingNbPrompt] = React.useState(null);
    const [wicketPickerOpen, setWicketPickerOpen] = React.useState(false);
    const [wicketTrigger, setWicketTrigger] = React.useState(null);
    const [wicketExtraPrompt, setWicketExtraPrompt] = React.useState(null);

    const { resolvePlayers } = usePlayerMap();
    const lastActionTime = React.useRef(0);

    const getResolvedPlayers = (team) => resolvePlayers(team?.players);
    const innings = match?.innings?.[match?.currentInningsIndex ?? 0];
    const currentBattingTeam = innings
        ? (innings.battingTeamId === match.teamA?.id ? match.teamA : match.teamB)
        : null;
    const totalPlayers = currentBattingTeam?.players?.length || 0;

    const SCORING_COOLDOWN = 800; // ms

    React.useEffect(() => {
        if (!match || !innings) return;

        if (!innings.currentBowlerId && match.status === 'LIVE' && !match.isFirstInningsComplete) {
            setBowlerSelector(true);
        } else if (!innings.strikerId && innings.totalWickets < totalPlayers - 1) {
            setBatsmanSelector('striker');
        } else if (!innings.nonStrikerId && innings.totalWickets < totalPlayers - 1 && totalPlayers > 1) {
            setBatsmanSelector('nonStriker');
        }
    }, [innings, match, innings?.strikerId, innings?.nonStrikerId, innings?.currentBowlerId, innings?.totalWickets, totalPlayers, match?.status, match?.isFirstInningsComplete]);

    React.useEffect(() => {
        if (!innings) return;

        if (ballsStripRef.current) {
            const scrollContainer = ballsStripRef.current;
            const timer = setTimeout(() => {
                scrollContainer.scrollTo({
                    left: scrollContainer.scrollWidth,
                    behavior: 'smooth'
                });
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [innings, innings?.balls?.length]);

    if (!match || !innings) {
        return (
            <div style={{ padding: '2rem', textAlign: 'center' }}>
                <p>Loading match data...</p>
                <Button onClick={() => window.location.reload()}>Retry</Button>
            </div>
        );
    }

    if (!currentBattingTeam) {
        return <div style={{ padding: '2rem', textAlign: 'center' }}>Invalid team data.</div>;
    }

    const striker = (innings.battingStats || []).find(p => p.id === innings.strikerId);
    const nonStriker = (innings.battingStats || []).find(p => p.id === innings.nonStrikerId);
    const bowler = (innings.bowlingStats || []).find(p => p.id === innings.currentBowlerId);

    const overStr = `${Math.floor(innings.totalBalls / 6)}.${innings.totalBalls % 6}`;
    const crr = (innings.totalRuns / (innings.totalBalls / 6 || 1)).toFixed(2);

    const isSecondInnings = match.currentInningsIndex === 1;
    const targetScore = isSecondInnings ? (match.innings[0].totalRuns + 1) : null;
    const runsNeeded = isSecondInnings ? Math.max(0, targetScore - innings.totalRuns) : null;
    const ballsRemaining = isSecondInnings ? Math.max(0, (match.oversPerInnings * 6) - innings.totalBalls) : null;
    const reqRate = isSecondInnings && ballsRemaining > 0 ? (runsNeeded / (ballsRemaining / 6)).toFixed(2) : '0.00';

    const partnershipRuns = innings.totalRuns - (innings.lastWicketScore || 0);
    const partnershipBalls = innings.totalBalls - (innings.ballsAtLastWicket || 0);
    const matchup = `${match.teamA?.name || 'Team A'} vs ${match.teamB?.name || 'Team B'}`;
    const winProbability = calculateWinProbability(match);
    const bowlingTeam = innings.bowlingTeamId === match.teamA?.id ? match.teamA : match.teamB;
    const fieldingPlayers = bowlingTeam ? getResolvedPlayers(bowlingTeam) : [];

    const triggerAnimation = (type) => {
        setActiveAnimation({ type, id: Date.now() });
        if (type === 'FOUR' || type === 'SIX') {
            setPulseScore(true);
            setTimeout(() => setPulseScore(false), 400);
        }
        setTimeout(() => setActiveAnimation(null), 1000);
    };

    const handleAddBall = (runs, extra = 'NONE', isWicket = false, wicketType = null, wicketMeta = null, options = {}) => {
        const { skipCooldown = false, ignoreFreeHitPrompt = false } = options;
        const now = Date.now();
        if (!skipCooldown && now - lastActionTime.current < SCORING_COOLDOWN) {
            console.log("Scoring throttled");
            return;
        }

        if (isWicket && isFreeHit && !ignoreFreeHitPrompt) {
            setPendingWicketPrompt({ runs, extra, isWicket, wicketType: wicketType || 'RUN_OUT', wicketMeta });
            return;
        }

        processBallAfterWicketCheck(runs, extra, isWicket, wicketType, wicketMeta);
    };

    const processBallAfterWicketCheck = (runs, extra, isWicket, wicketType, wicketMeta) => {
        if (extra === 'NB') {
            setPendingNbPrompt({ runs, extra, isWicket, wicketType, wicketMeta });
            return;
        }
        commitBall(runs, extra, isWicket, wicketType, wicketMeta);
    };

    const commitBall = (runs, extra, isWicket, wicketType = null, wicketMeta = null, isNextFreeHit = false) => {
        lastActionTime.current = Date.now();
        addBall(runs, extra, isWicket, wicketType, wicketMeta);

        // Handle Free Hit state updates
        if (extra === 'NB') {
            setIsFreeHit(isNextFreeHit);
        } else if (extra === 'NONE' || extra === 'BY' || extra === 'LB') {
            // A legitimate ball (even with byes/leg byes) consumes the free hit
            setIsFreeHit(false);
        }
        // If it's a Wide (WD) on a Free Hit, the Free Hit state persists for the next legal delivery.

        if (isWicket) triggerAnimation('WICKET');
        else if (runs === 4 && extra === 'NONE') triggerAnimation('FOUR');
        else if (runs === 6 && extra === 'NONE') triggerAnimation('SIX');
    };

    const initiateWicketFlow = () => {
        if (!innings || !innings.currentBowlerId || match.status === 'COMPLETED') return;
        if (isFreeHit) {
            handleAddBall(0, 'NONE', true, 'RUN_OUT');
            return;
        }
        setWicketTrigger({ runs: 0, extra: 'NONE' });
        setWicketPickerOpen(true);
    };

    const openWicketExtraPrompt = (type, runs, extra) => {
        const defaultFielderId = fieldingPlayers[0]?.id || '';
        const defaultAssistId = fieldingPlayers[1]?.id || defaultFielderId;
        setWicketExtraPrompt({
            type,
            runs,
            extra,
            fielderId: defaultFielderId,
            assistId: defaultAssistId
        });
    };

    const WICKET_TYPES_WITH_FIELDER = new Set(['CAUGHT', 'RUN_OUT', 'STUMPED']);

    const handleWicketSelection = (type) => {
        if (!wicketTrigger) return;
        const { runs, extra } = wicketTrigger;
        setWicketPickerOpen(false);
        setWicketTrigger(null);
        if (WICKET_TYPES_WITH_FIELDER.has(type)) {
            openWicketExtraPrompt(type, runs, extra);
            return;
        }
        handleAddBall(runs, extra, true, type);
    };

    const handleWicketExtraConfirm = () => {
        if (!wicketExtraPrompt) return;
        const { runs, extra, type, fielderId, assistId } = wicketExtraPrompt;
        const meta = {};
        if (fielderId) meta.fielderId = fielderId;
        if (type === 'RUN_OUT' && assistId) meta.assistId = assistId;
        setWicketExtraPrompt(null);
        handleAddBall(runs, extra, true, type, Object.keys(meta).length ? meta : null, { skipCooldown: true, ignoreFreeHitPrompt: true });
    };

    const handleWicketExtraCancel = () => {
        setWicketExtraPrompt(null);
    };

    const closeWicketPicker = () => {
        setWicketPickerOpen(false);
        setWicketTrigger(null);
    };

    const handlePendingWicketYes = (runs, extra) => {
        setPendingWicketPrompt(null);
        openWicketExtraPrompt('RUN_OUT', runs, extra);
    };

    // Unused handleExtraSelect removed


    const battingTeam = innings.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;
    const availablePlayers = getResolvedPlayers(battingTeam).filter(p => {
        const stats = (innings.battingStats || []).find(bs => bs.id === p.id);
        const isDismissed = stats ? stats.dismissed : false;
        const otherPlayerId = batsmanSelector === 'striker' ? innings.nonStrikerId : innings.strikerId;
        return !isDismissed && p.id !== otherPlayerId;
    });

    const handlePlayerSelect = (playerId) => {
        if (batsmanSelector === 'striker') setBatsman(playerId, null);
        else setBatsman(null, playerId);
        setBatsmanSelector(null);
    };

    const handleBowlerSelect = (playerId) => {
        setBowler(playerId);
        setBowlerSelector(false);
    };

    return (
        <div className="scoring-dashboard neo-scoreboard">
            {activeAnimation && (
                <div className="event-overlay">
                    <div className={`event-text ${activeAnimation.type.toLowerCase()} animate-${activeAnimation.type.toLowerCase()}`}>
                        {activeAnimation.type}
                    </div>
                </div>
            )}

            <div className="neo-scroll-area">
                <div className={`neo-hero ${pulseScore ? 'pulse-animation' : ''} ${activeAnimation ? `feedback-${activeAnimation.type.toLowerCase()}` : ''}`} style={{ borderRadius: '16px', padding: '10px 14px' }}>
                    <div className="neo-hero-row" style={{ marginBottom: '2px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button onClick={() => window.location.reload()} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: '50%', width: '30px', height: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', cursor: 'pointer' }}>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                            </button>
                            <p className="neo-matchup" style={{ fontSize: '0.8rem' }}>{matchup}</p>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {isFreeHit && (
                                <span className="neo-live-pill" style={{ background: 'var(--accent)', color: 'white', border: 'none', fontSize: '0.65rem', padding: '3px 8px', letterSpacing: '1px', animation: 'pulse 1.5s infinite' }}>FREE HIT</span>
                            )}
                            <span className="neo-live-pill" style={{ fontSize: '0.6rem', padding: '2px 6px' }}>LIVE</span>
                        </div>
                    </div>

                    <div className="neo-score-line" style={{ display: 'flex', alignItems: 'baseline' }}>
                        <span className="score-runs" style={{ fontSize: '3rem' }}>{innings.totalRuns}</span>
                        <span className="score-sep" style={{ fontSize: '2rem' }}>/</span>
                        <span className="score-wickets" style={{ fontSize: '2.5rem' }}>{innings.totalWickets}</span>
                        <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                            <p className="neo-metric-value" style={{ fontSize: '1.2rem', margin: 0 }}>{overStr}</p>
                            <p className="neo-metric-label" style={{ fontSize: '0.55rem', margin: 0 }}>OVERS</p>
                        </div>
                    </div>

                    <div className="neo-metrics" style={{ marginTop: '0', display: 'flex', justifyContent: 'space-between', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '4px' }}>
                        <div style={{ display: 'flex', gap: '12px' }}>
                            <div>
                                <span className="neo-metric-label" style={{ fontSize: '0.5rem' }}>CRR: </span>
                                <span className="neo-metric-value" style={{ fontSize: '0.8rem' }}>{crr}</span>
                            </div>
                            <div>
                                <span className="neo-metric-label" style={{ fontSize: '0.5rem' }}>P/S: </span>
                                <span className="neo-metric-value" style={{ fontSize: '0.8rem' }}>{partnershipRuns}</span>
                            </div>
                        </div>
                        {isSecondInnings && (
                            <div>
                                <span className="neo-metric-label" style={{ fontSize: '0.5rem' }}>NEED: </span>
                                <span className="neo-metric-value" style={{ fontSize: '0.8rem' }}>{runsNeeded}</span>
                            </div>
                        )}
                    </div>

                    <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', gap: '8px' }}>
                            <span className="neo-metric-label" style={{ fontSize: '0.55rem' }}>{winProbability.phaseLabel}</span>
                            <span className="neo-metric-value" style={{ fontSize: '0.72rem' }}>
                                {match.teamA?.name}: {winProbability.teamA.toFixed(0)}% | {match.teamB?.name}: {winProbability.teamB.toFixed(0)}%
                            </span>
                        </div>
                        <div style={{
                            height: '8px',
                            borderRadius: '999px',
                            overflow: 'hidden',
                            background: 'rgba(255,255,255,0.08)',
                            display: 'flex'
                        }}>
                            <div style={{
                                width: `${winProbability.teamA}%`,
                                background: 'linear-gradient(90deg, var(--primary), #5eb6ff)',
                                transition: 'width 0.25s ease'
                            }} />
                            <div style={{
                                width: `${winProbability.teamB}%`,
                                background: 'linear-gradient(90deg, var(--accent), #ffe36d)',
                                transition: 'width 0.25s ease'
                            }} />
                        </div>
                    </div>
                </div>

                <div className="recent-balls-parent neo-balls-wrap" style={{ margin: '0 -8px' }}>
                    <div className="recent-balls-strip neo-balls-strip" ref={ballsStripRef} style={{ padding: '4px 8px' }}>
                        {innings.balls.length === 0 ? (
                            <p className="neo-empty" style={{ fontSize: '0.7rem' }}>Waiting for first ball...</p>
                        ) : (
                            innings.balls.slice(-24).map((ball, idx) => (
                                <div
                                    key={idx}
                                    className={`ball-circle neo-ball ${ball.isWicket ? 'neo-ball-w' : ''} ${ball.runs === 4 ? 'neo-ball-4' : ''} ${ball.runs === 6 ? 'neo-ball-6' : ''}`}
                                    style={{ width: '30px', height: '30px', minWidth: '30px', fontSize: '0.75rem' }}
                                >
                                    {ball.isWicket ? 'W' : (ball.extraType && ball.extraType !== 'NONE' ? `${ball.runs}${ball.extraType.toLowerCase().charAt(0)}` : ball.runs)}
                                </div>
                            ))
                        )}
                    </div>
                </div>

                <div className="neo-player-rows">
                    <div className={`neo-player-row ${innings.strikerId ? 'active' : ''}`} onClick={() => !innings.strikerId && setBatsmanSelector('striker')}>
                        <div>
                            <span className="neo-row-name">{striker ? striker.name : 'Select Striker'}</span>
                            {innings.strikerId && <span style={{ marginLeft: '4px', color: 'var(--primary)', fontSize: '0.7rem' }}>*</span>}
                        </div>
                        <span className="neo-row-stats">{striker ? `${striker.runs} (${striker.balls})` : '-'}</span>
                    </div>

                    <div className={`neo-player-row ${innings.nonStrikerId ? '' : ''}`} onClick={() => !innings.nonStrikerId && setBatsmanSelector('nonStriker')}>
                        <span className="neo-row-name">{nonStriker ? nonStriker.name : 'Select Non-Striker'}</span>
                        <span className="neo-row-stats">{nonStriker ? `${nonStriker.runs} (${nonStriker.balls})` : '-'}</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center', margin: '2px 0' }}>
                        <span style={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: '0.65rem' }}>
                            Partnership: {partnershipRuns} ({partnershipBalls} balls)
                        </span>
                    </div>

                    <div className="neo-player-row" style={{ background: 'rgba(255,100,100,0.03)', marginTop: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                            <span className="neo-row-name" style={{ fontSize: '0.85rem' }}>{bowler ? bowler.name : 'No Bowler'}</span>
                            <Button variant="secondary" onClick={() => setBowlerSelector(true)} style={{ height: '24px', padding: '0 8px', fontSize: '0.65rem', marginLeft: '8px', minWidth: '0' }}>CHANGE</Button>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <span className="neo-row-stats" style={{ fontSize: '0.85rem' }}>{bowler ? `${bowler.wickets}-${bowler.runs} (${bowler.overs})` : '-'}</span>
                            {isSecondInnings && ballsRemaining > 0 && <div style={{ fontSize: '0.6rem', color: 'var(--accent)' }}>RRR {reqRate}</div>}
                        </div>
                    </div>
                </div>
            </div>

            <div className="neo-fixed-bottom">
                <div className="neo-keypad-wrap" style={{ position: 'relative' }}>
                    {!innings.currentBowlerId && (
                        <div className="neo-overlay-blocker" style={{ borderRadius: '12px' }}>
                            <Button onClick={() => setBowlerSelector(true)}>Select Bowler</Button>
                        </div>
                    )}

                    <div className="action-grid neo-keypad" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                        {keypadMode === 'STANDARD' ? (
                            [
                                { label: '0', val: 0 },
                                { label: '1', val: 1 },
                                { label: '2', val: 2 },
                                { label: '3', val: 3 },
                                { label: '4', val: 4 },
                                { label: '6', val: 6 },
                                { label: 'WD', mode: 'WD' },
                                { label: 'NB', mode: 'NB' },
                                { label: 'BY', mode: 'BY' },
                                { label: 'LB', mode: 'LB' },
                                { label: 'OUT', val: 'WICKET' },
                                { label: 'UNDO', action: 'UNDO' }
                            ].map((btn) => {
                                const isWicket = btn.val === 'WICKET';
                                const isBoundary = btn.val === 4 || btn.val === 6;
                                const isMode = !!btn.mode;
                                const isAction = !!btn.action;

                                return (
                                    <button
                                        key={btn.label}
                                        onClick={() => {
                                            if (isMode) setKeypadMode(btn.mode);
                                            else if (isAction && btn.action === 'UNDO') undoLastBall();
                                            else if (isWicket) initiateWicketFlow();
                                            else handleAddBall(btn.val);
                                        }}
                                        className={`neo-key-btn ${isBoundary ? 'neo-key-boundary' : ''} ${isWicket ? 'neo-key-out' : ''} ${isAction ? 'neo-key-action' : ''} ${btn.mode === 'BY' ? 'neo-key-by' : ''} ${btn.mode === 'LB' ? 'neo-key-lb' : ''}`}
                                        style={{ height: '64px', fontSize: isAction ? '1rem' : '1.8rem', opacity: (!innings.currentBowlerId || match.status === 'COMPLETED') ? 0.4 : 1 }}
                                    >
                                        {btn.label}
                                    </button>
                                );
                            })
                        ) : (
                            // Inline Extra Selection (WD/NB/BY/LB)
                            [
                                ... (keypadMode === 'WD' || keypadMode === 'BY' || keypadMode === 'LB' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 6]).map(r => ({ label: `+${r}`, val: r })),
                                { label: 'BACK', mode: 'STANDARD' }
                            ].map((btn, i) => (
                                <button
                                    key={i}
                                    onClick={() => {
                                        if (btn.mode) setKeypadMode('STANDARD');
                                        else {
                                            handleAddBall(btn.val, keypadMode);
                                            setKeypadMode('STANDARD');
                                        }
                                    }}
                                    className={`neo-key-btn ${btn.mode ? '' : 'neo-key-extra'}`}
                                    style={{ height: '64px', fontSize: btn.mode ? '1rem' : '1.8rem' }}
                                >
                                    {btn.label}
                                </button>
                            ))
                        )}
                    </div>
                </div>

                <div className="neo-bottom-actions" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px' }}>
                    <Button variant="secondary" onClick={swapBatsmen} className="neo-bottom-btn" style={{ height: '64px', fontSize: '0.8rem', padding: 0 }}>
                        <span style={{ display: 'block', fontSize: '1.2rem', marginBottom: '2px' }}>🔄</span>
                        <span style={{ fontSize: '0.7rem' }}>SWAP</span>
                    </Button>
                    <Button variant="secondary" onClick={async () => {
                        if (window.confirm('Abandon match?')) {
                            const { matchesDB } = await import('../utils/db');
                            const updatedMatch = { ...match, status: 'COMPLETED', result: 'No Result (Abandoned)', winnerId: 'NO_RESULT', winnerName: 'No Result', completedAt: Date.now() };
                            if (onUpdateMatch) onUpdateMatch(updatedMatch);
                            await matchesDB.save(updatedMatch);
                        }
                    }} className="neo-bottom-btn neo-bottom-warning" style={{ height: '64px', fontSize: '0.7rem', opacity: 0.7, padding: 0 }}>
                        <span style={{ display: 'block', fontSize: '1rem', marginBottom: '2px' }}>⚠️</span>
                        <span>ABANDON</span>
                    </Button>
                </div>
            </div>

            {match.status === 'COMPLETED' && (
                <p style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '1rem' }}>
                    Match is completed (Scoring locked)
                </p>
            )}

            {/* Custom Free Hit & No-Ball Prompts */}
            {pendingWicketPrompt && (
                <div className="modal-overlay" style={{ background: 'rgba(5, 10, 20, 0.9)', backdropFilter: 'blur(15px)', zIndex: 3000, flexDirection: 'column', gap: '20px' }}>
                    <div className="glass-card" style={{ padding: '24px', textAlign: 'center', width: '90%', maxWidth: '340px' }}>
                        <h2 style={{ color: 'var(--accent)', marginBottom: '12px' }}>FREE HIT ACTIVE!</h2>
                        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '24px' }}>
                            On a Free Hit, batsmen can only be dismissed via Run Out (or Obstructing the Field).
                        </p>
                        <h3 style={{ marginBottom: '24px' }}>Is it a Run Out?</h3>
                        <div style={{ display: 'flex', gap: '12px' }}>
                            <Button 
                                onClick={() => handlePendingWicketYes(pendingWicketPrompt.runs, pendingWicketPrompt.extra)}
                                style={{ flex: 1, padding: '12px', fontSize: '1rem' }}
                            >
                                YES
                            </Button>
                            <Button 
                                variant="secondary"
                                onClick={() => setPendingWicketPrompt(null)} 
                                style={{ flex: 1, padding: '12px', fontSize: '1rem' }}
                            >
                                NO
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {pendingNbPrompt && (
                <div className="modal-overlay" style={{ background: 'rgba(5, 10, 20, 0.9)', backdropFilter: 'blur(15px)', zIndex: 3000, flexDirection: 'column', gap: '20px' }}>
                    <div className="glass-card" style={{ padding: '24px', textAlign: 'center', width: '90%', maxWidth: '340px' }}>
                        <h2 style={{ color: 'var(--primary)', marginBottom: '12px' }}>NO BALL</h2>
                        <h3 style={{ marginBottom: '24px' }}>Is it a Free Hit?</h3>
                        <div style={{ display: 'flex', gap: '12px' }}>
                            <Button 
                                onClick={() => {
                                    const { runs, extra, isWicket, wicketType, wicketMeta } = pendingNbPrompt;
                                    setPendingNbPrompt(null);
                                    commitBall(runs, extra, isWicket, wicketType, wicketMeta, true);
                                }} 
                                style={{ flex: 1, padding: '12px', fontSize: '1rem', background: '#22c55e', color: 'white' }}
                            >
                                YES
                            </Button>
                            <Button 
                                variant="secondary"
                                onClick={() => {
                                    const { runs, extra, isWicket, wicketType, wicketMeta } = pendingNbPrompt;
                                    setPendingNbPrompt(null);
                                    commitBall(runs, extra, isWicket, wicketType, wicketMeta, false);
                                }} 
                                style={{ flex: 1, padding: '12px', fontSize: '1rem', background: '#ef4444', color: 'white' }}
                            >
                                NO
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {wicketPickerOpen && wicketTrigger && (
                <div className="modal-overlay" style={{ background: 'rgba(5, 10, 20, 0.92)', backdropFilter: 'blur(15px)', zIndex: 3100, flexDirection: 'column', gap: '18px' }}>
                    <div className="glass-card" style={{ padding: '24px', textAlign: 'center', width: '90%', maxWidth: '360px' }}>
                        <h2 style={{ marginBottom: '12px', fontSize: '1.2rem' }}>How was the wicket taken?</h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
                            {WICKET_OPTIONS.map(option => (
                                <Button
                                    key={option.value}
                                    onClick={() => handleWicketSelection(option.value)}
                                    style={{ padding: '10px 8px', fontSize: '0.9rem' }}
                                >
                                    {option.label}
                                </Button>
                            ))}
                        </div>
                        <Button variant="secondary" onClick={closeWicketPicker} style={{ marginTop: '12px', width: '100%', padding: '10px', fontSize: '0.9rem' }}>
                            Cancel
                        </Button>
                    </div>
                </div>
            )}

            {wicketExtraPrompt && (
                <div className="modal-overlay" style={{ background: 'rgba(5, 10, 20, 0.92)', backdropFilter: 'blur(15px)', zIndex: 3150, flexDirection: 'column', gap: '18px' }}>
                    <div className="glass-card" style={{ padding: '24px', textAlign: 'center', width: '90%', maxWidth: '360px' }}>
                        <h2 style={{ marginBottom: '12px', fontSize: '1.2rem' }}>
                            {wicketExtraPrompt.type === 'RUN_OUT' ? 'Record Run Out' : wicketExtraPrompt.type === 'CAUGHT' ? 'Record Catch' : 'Record Stumping'}
                        </h2>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '12px' }}>
                            {(wicketExtraPrompt.type === 'CAUGHT' || wicketExtraPrompt.type === 'RUN_OUT' || wicketExtraPrompt.type === 'STUMPED') && (
                                <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                    {wicketExtraPrompt.type === 'STUMPED' ? 'Keeper' : 'Fielder'}
                                    <select
                                        value={wicketExtraPrompt.fielderId || ''}
                                        onChange={(e) => setWicketExtraPrompt(prev => ({ ...prev, fielderId: e.target.value }))}
                                        style={{ marginTop: '4px', width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: '#0c0f14', color: 'white' }}
                                    >
                                        <option value="">Select player</option>
                                        {fieldingPlayers.map(player => (
                                            <option key={player.id} value={player.id}>{player.name}</option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            {wicketExtraPrompt.type === 'RUN_OUT' && (
                                <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                    Thrower
                                    <select
                                        value={wicketExtraPrompt.assistId || ''}
                                        onChange={(e) => setWicketExtraPrompt(prev => ({ ...prev, assistId: e.target.value }))}
                                        style={{ marginTop: '4px', width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: '#0c0f14', color: 'white' }}
                                    >
                                        <option value="">Select player</option>
                                        {fieldingPlayers.map(player => (
                                            <option key={player.id} value={player.id}>{player.name}</option>
                                        ))}
                                    </select>
                                </label>
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: '12px' }}>
                            <Button onClick={handleWicketExtraConfirm} style={{ flex: 1, padding: '10px', fontSize: '0.9rem' }}>
                                Confirm
                            </Button>
                            <Button variant="secondary" onClick={handleWicketExtraCancel} style={{ flex: 1, padding: '10px', fontSize: '0.9rem' }}>
                                Cancel
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Compact Selectors */}
            {batsmanSelector && (
                <div className="modal-overlay" onClick={() => setBatsmanSelector(null)} style={{ background: 'rgba(5, 10, 20, 0.9)', backdropFilter: 'blur(15px)', zIndex: 3000 }}>
                    <div className="modal-content glass-card" onClick={e => e.stopPropagation()} style={{ padding: '16px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--glass-border)', borderRadius: '24px' }}>
                        <h3 className="neo-row-name" style={{ marginBottom: '12px', textAlign: 'center' }}>Select {batsmanSelector === 'striker' ? 'Striker' : 'Non-Striker'}</h3>
                        <div className="team-grid" style={{ gridTemplateColumns: '1fr', gap: '8px' }}>
                            {availablePlayers.map(player => (
                                <div key={player.id} className="neo-player-row" onClick={() => handlePlayerSelect(player.id)}>
                                    <span className="neo-row-name">{player.name}</span>
                                    <span className="neo-row-stats">{player.role || 'Player'}</span>
                                </div>
                            ))}
                        </div>
                        <Button variant="secondary" onClick={() => setBatsmanSelector(null)} className="btn-block" style={{ marginTop: '12px' }}>Cancel</Button>
                    </div>
                </div>
            )}

            {bowlerSelector && (
                <div className="modal-overlay" onClick={() => setBowlerSelector(false)} style={{ background: 'rgba(5, 10, 20, 0.9)', backdropFilter: 'blur(15px)', zIndex: 3000 }}>
                    <div className="modal-content glass-card" onClick={e => e.stopPropagation()} style={{ padding: '16px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--glass-border)', borderRadius: '24px' }}>
                        <h3 className="neo-row-name" style={{ marginBottom: '12px', textAlign: 'center' }}>Select Bowler</h3>
                        <div className="team-grid" style={{ gridTemplateColumns: '1fr', gap: '8px' }}>
                            {getResolvedPlayers(bowlingTeam).filter(p => p.id !== (innings.balls.length > 0 && innings.totalBalls % 6 === 0 ? innings.balls[innings.balls.length - 1].bowlerId : null)).map(player => (
                                <div key={player.id} className="neo-player-row" onClick={() => handleBowlerSelect(player.id)}>
                                    <span className="neo-row-name">{player.name}</span>
                                    <span className="neo-row-stats">{player.role || 'Player'}</span>
                                </div>
                            ))}
                        </div>
                        <Button variant="secondary" onClick={() => setBowlerSelector(false)} className="btn-block" style={{ marginTop: '12px' }}>Cancel</Button>
                    </div>
                </div>
            )}

            {/* Innings / Match Overlays */}
            {match.isFirstInningsComplete && match.currentInningsIndex === 0 && (
                <div className="modal-overlay" style={{ background: 'rgba(5, 10, 20, 0.95)', backdropFilter: 'blur(20px)', zIndex: 4000, flexDirection: 'column', gap: '20px' }}>
                    <div style={{ textAlign: 'center' }}>
                        <h2 className="neo-metric-label" style={{ fontSize: '1.2rem', color: 'var(--primary)' }}>INNINGS COMPLETE</h2>
                        <h1 className="score-runs" style={{ fontSize: '4rem', margin: '10px 0' }}>{innings.totalRuns}/{innings.totalWickets}</h1>
                        <p className="neo-row-name" style={{ opacity: 0.7 }}>Overs: {overStr}</p>
                    </div>
                    <div className="glass-card" style={{ padding: '20px', textAlign: 'center', width: '240px' }}>
                        <p className="neo-metric-label" style={{ fontSize: '0.7rem' }}>TARGET</p>
                        <h2 className="score-runs" style={{ fontSize: '2.5rem' }}>{innings.totalRuns + 1}</h2>
                    </div>
                    <Button onClick={startSecondInnings} className="btn-block" style={{ maxWidth: '280px', padding: '18px', fontSize: '1.1rem' }}>Start 2nd Innings</Button>
                </div>
            )}

            {match.status === 'COMPLETED' && (
                <div className="modal-overlay" style={{ background: 'rgba(5, 10, 20, 0.98)', backdropFilter: 'blur(25px)', zIndex: 5000, flexDirection: 'column', gap: '24px' }}>
                    <div className="event-overlay" style={{ position: 'relative', top: 'auto', left: 'auto', background: 'none', height: 'auto' }}>
                        <div className="event-text six" style={{ fontSize: '3.5rem', textShadow: '0 0 30px var(--primary)' }}>MATCH OVER</div>
                    </div>
                    <div className="glass-card" style={{ padding: '30px', textAlign: 'center', width: '85%', maxWidth: '340px', border: '1px solid var(--primary)' }}>
                        <h3 className="neo-row-name" style={{ color: 'var(--primary)', fontSize: '1.4rem', marginBottom: '10px' }}>{match.winnerId === 'TIE' ? 'MATCH TIED' : `${match.winnerName || 'Winner'} WON`}</h3>
                        <p className="neo-metric-label" style={{ fontSize: '0.9rem', color: '#fff' }}>{match.result}</p>
                    </div>
                    <Button onClick={() => window.location.reload()} className="btn-block" style={{ maxWidth: '280px' }}>Close Scoreboard</Button>
                </div>
            )}
        </div>
    );
};
