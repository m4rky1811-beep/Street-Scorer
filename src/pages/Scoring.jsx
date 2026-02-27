import React from 'react';
import { useScoreboard } from '../hooks/useScoreboard';
import { Button, Card } from '../components/Common';
import { usePlayerMap } from '../hooks/usePlayers';

export const ScoringDashboard = ({ initialMatch, onUpdateMatch }) => {
    const { match, addBall, undoLastBall, canUndo, startSecondInnings, setBatsman, setBowler, swapBatsmen } = useScoreboard(initialMatch, onUpdateMatch);
    const ballsStripRef = React.useRef(null);

    const [extraSelector, setExtraSelector] = React.useState(null); // 'WD', 'NB', or null
    const [batsmanSelector, setBatsmanSelector] = React.useState(null); // 'striker', 'nonStriker', or null
    const [bowlerSelector, setBowlerSelector] = React.useState(false);
    const [activeAnimation, setActiveAnimation] = React.useState(null); // { type: 'FOUR'|'SIX'|'WICKET', id: Date.now() }
    const [pulseScore, setPulseScore] = React.useState(false);
    const { playerMap, resolvePlayer, resolvePlayers, loading: playersLoading } = usePlayerMap();

    React.useEffect(() => {
        console.log("[ScoringDashboard] Match Data:", match);
    }, [match]);

    // Players are now loaded via usePlayerMap hook

    // Helper to get resolved players for a team
    const getResolvedPlayers = (team) => resolvePlayers(team?.players);

    if (!match || !match.innings || !match.innings[match.currentInningsIndex]) {
        return (
            <div style={{ padding: '2rem', textAlign: 'center' }}>
                <p>Loading match data...</p>
                <Button onClick={() => window.location.reload()}>Retry</Button>
            </div>
        );
    }

    const innings = match.innings[match.currentInningsIndex];
    const currentBattingTeam = innings.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;

    if (!currentBattingTeam) {
        return <div style={{ padding: '2rem', textAlign: 'center' }}>Invalid team data.</div>;
    }

    const totalPlayers = currentBattingTeam.players?.length || 0;

    // Auto-trigger selection if a batsman or bowler is missing
    React.useEffect(() => {
        // Prioritize Bowler selection (mandatory at start of over/innings)
        if (!innings.currentBowlerId && match.status === 'LIVE' && !match.isFirstInningsComplete) {
            setBowlerSelector(true);
        } else if (!innings.strikerId && innings.totalWickets < totalPlayers - 1) {
            setBatsmanSelector('striker');
        } else if (!innings.nonStrikerId && innings.totalWickets < totalPlayers - 1 && totalPlayers > 1) {
            setBatsmanSelector('nonStriker');
        }
    }, [innings.strikerId, innings.nonStrikerId, innings.currentBowlerId, innings.totalWickets, totalPlayers, match.status, match.isFirstInningsComplete]);

    // Auto-scroll Latest Balls
    React.useEffect(() => {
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
    }, [innings.balls.length]);

    const striker = (innings.battingStats || []).find(p => p.id === innings.strikerId);
    const nonStriker = (innings.battingStats || []).find(p => p.id === innings.nonStrikerId);
    const bowler = (innings.bowlingStats || []).find(p => p.id === innings.currentBowlerId);

    const overStr = `${Math.floor(innings.totalBalls / 6)}.${innings.totalBalls % 6}`;


    const triggerAnimation = (type) => {
        setActiveAnimation({ type, id: Date.now() });
        if (type === 'FOUR' || type === 'SIX') {
            setPulseScore(true);
            setTimeout(() => setPulseScore(false), 400);
        }
        setTimeout(() => setActiveAnimation(null), 1000);
    };

    const handleAddBall = (runs, extra = 'NONE', isWicket = false) => {
        addBall(runs, extra, isWicket);
        if (isWicket) triggerAnimation('WICKET');
        else if (runs === 4 && extra === 'NONE') triggerAnimation('FOUR');
        else if (runs === 6 && extra === 'NONE') triggerAnimation('SIX');
    };

    const handleExtraSelect = (runs) => {
        handleAddBall(runs, extraSelector);
        setExtraSelector(null);
    };


    const isSecondInnings = match.currentInningsIndex === 1;
    const targetScore = isSecondInnings ? (match.innings[0].totalRuns + 1) : null;
    const runsNeeded = isSecondInnings ? Math.max(0, targetScore - innings.totalRuns) : null;
    const ballsRemaining = isSecondInnings ? Math.max(0, (match.oversPerInnings * 6) - innings.totalBalls) : null;

    const battingTeam = innings.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;
    const availablePlayers = getResolvedPlayers(battingTeam).filter(p => {
        const stats = (innings.battingStats || []).find(bs => bs.id === p.id);
        const isDismissed = stats ? stats.dismissed : false;
        const otherPlayerId = batsmanSelector === 'striker' ? innings.nonStrikerId : innings.strikerId;
        return !isDismissed && p.id !== otherPlayerId;
    });

    const handlePlayerSelect = (playerId) => {
        if (batsmanSelector === 'striker') {
            setBatsman(playerId, null);
        } else {
            setBatsman(null, playerId);
        }
        setBatsmanSelector(null);
    };

    const handleBowlerSelect = (playerId) => {
        setBowler(playerId);
        setBowlerSelector(false);
    };

    const bowlingTeam = innings.bowlingTeamId === match.teamA?.id ? match.teamA : match.teamB;
    const availableBowlers = getResolvedPlayers(bowlingTeam).filter(p => p.id !== innings.currentBowlerId);
    const isOverComplete = innings.totalBalls > 0 && innings.totalBalls % 6 === 0;


    return (
        <div className="scoring-dashboard" style={{
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            maxHeight: '100%',
            overflow: 'hidden'
        }}>
            {/* 1. TOP SECTION: Shrink-resistant info area */}
            <div className="scoring-info-area" style={{
                flex: 1,
                overflowY: 'auto',
                padding: '0 4px'
            }}>
                {/* Event Animation Overlay */}
                {activeAnimation && (
                    <div className="event-overlay">
                        <div className={`event-text ${activeAnimation.type.toLowerCase()} animate-${activeAnimation.type.toLowerCase()}`}>
                            {activeAnimation.type}
                        </div>
                    </div>
                )}

                {match.tossWinnerTeamId && (
                    <div style={{
                        fontSize: '0.8rem',
                        color: 'var(--text-secondary)',
                        marginBottom: '0.5rem',
                        textAlign: 'center',
                        background: 'rgba(255,255,255,0.05)',
                        padding: '4px 12px',
                        borderRadius: '20px',
                        display: 'inline-block',
                        margin: '0 auto 1rem',
                        width: 'auto'
                    }}>
                        Toss: {match.tossWinnerTeamId === match.teamA.id ? match.teamA.name : match.teamB.name} ({match.tossDecision})
                    </div>
                )}

                <Card
                    className={`scoreboard-card ${pulseScore ? 'pulse-animation' : ''} ${activeAnimation ? `feedback-${activeAnimation.type.toLowerCase()}` : ''}`}
                    style={{
                        marginBottom: '0.5rem',
                        background: 'var(--surface-light)',
                        borderTop: activeAnimation ? `3px solid ${activeAnimation.type === 'WICKET' ? 'var(--error)' : 'var(--primary)'}` : 'none',
                        padding: '12px'
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                        <div>
                            <div style={{ display: 'flex', alignItems: 'baseline' }}>
                                <span className="score-runs">{innings.totalRuns}</span>
                                <span className="score-sep">/</span>
                                <span className="score-wickets">{innings.totalWickets}</span>
                            </div>
                            <p style={{ color: 'var(--primary)', margin: 0 }}>Overs: {overStr} ({match.oversPerInnings})</p>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', margin: 0, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '1px' }}>CRR</p>
                            <h3 style={{ margin: 0, fontSize: '1.4rem' }}>{(innings.totalRuns / (innings.totalBalls / 6 || 1)).toFixed(2)}</h3>
                        </div>
                    </div>

                    <div style={{
                        marginTop: '0.8rem',
                        paddingTop: '0.8rem',
                        borderTop: '1px solid rgba(255,255,255,0.05)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                    }}>
                        <div style={{ flex: 1 }}>
                            <p style={{ margin: 0, fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Current Partnership</p>
                            <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: '800', color: 'white' }}>
                                {innings.totalRuns - (innings.lastWicketScore || 0)} <span style={{ fontWeight: 'normal', opacity: 0.6, fontSize: '0.8rem' }}>({innings.totalBalls - (innings.ballsAtLastWicket || 0)} balls)</span>
                            </p>
                        </div>

                        {isSecondInnings && match.status === 'LIVE' && (
                            <div style={{ textAlign: 'right' }}>
                                {runsNeeded <= 0 ? (
                                    <p style={{ margin: 0, color: 'var(--success)', fontWeight: 'bold', fontSize: '0.9rem' }}>Target Achieved 🏆</p>
                                ) : ballsRemaining <= 0 ? (
                                    <p style={{ margin: 0, color: 'var(--error)', fontWeight: 'bold', fontSize: '0.9rem' }}>Match Lost ❌</p>
                                ) : (
                                    <>
                                        <p style={{ margin: 0, fontSize: '0.7rem', color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Req. Run Rate</p>
                                        <h3 style={{ margin: 0, color: 'var(--accent)', fontSize: '1.2rem' }}>{(runsNeeded / (ballsRemaining / 6)).toFixed(2)}</h3>
                                    </>
                                )}
                            </div>
                        )}
                    </div>

                    {isSecondInnings && match.status === 'LIVE' && runsNeeded > 0 && ballsRemaining > 0 && (
                        <div style={{
                            marginTop: '0.6rem',
                            padding: '8px',
                            background: 'rgba(255, 171, 0, 0.05)',
                            borderRadius: '8px',
                            border: '1px solid rgba(255, 171, 0, 0.1)',
                            textAlign: 'center'
                        }}>
                            <p style={{ color: 'var(--accent)', fontWeight: '600', fontSize: '0.85rem', margin: 0 }}>
                                Need <span style={{ fontSize: '1rem', fontWeight: '900' }}>{runsNeeded}</span> runs in <span style={{ fontSize: '1rem', fontWeight: '900' }}>{ballsRemaining}</span> balls
                            </p>
                        </div>
                    )}
                </Card>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '0.5rem', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <Card className={innings.strikerId ? 'active-player' : 'inactive-player'} onClick={() => !innings.strikerId && setBatsmanSelector('striker')}>
                        <p style={{ fontSize: '0.7rem', color: 'var(--primary)', margin: '0 0 4px 0' }}>Striker</p>
                        <p style={{ margin: 0, fontWeight: 'bold', fontSize: '0.85rem' }}>{striker ? `${striker.name} ${striker.runs}(${striker.balls})` : 'Select Striker'}*</p>
                    </Card>

                    <Button
                        variant="secondary"
                        onClick={swapBatsmen}
                        disabled={!innings.strikerId || !innings.nonStrikerId || match.status === 'COMPLETED'}
                        style={{
                            padding: '4px',
                            minWidth: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            fontSize: '0.9rem',
                            background: 'rgba(255,255,255,0.05)',
                            border: '1px solid var(--glass-border)',
                        }}
                    >
                        ↔️
                    </Button>

                    <Card className={innings.nonStrikerId ? (innings.strikerId ? 'inactive-player' : '') : ''} onClick={() => !innings.nonStrikerId && setBatsmanSelector('nonStriker')}>
                        <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', margin: '0 0 4px 0' }}>Non-Striker</p>
                        <p style={{ margin: 0, fontSize: '0.85rem' }}>{nonStriker ? `${nonStriker.name} ${nonStriker.runs}(${nonStriker.balls})` : 'Select Non-Striker'}</p>
                    </Card>
                </div>

                {/* Recent Balls Tracker */}
                <div className="recent-balls-parent" style={{ marginBottom: '0.75rem' }}>
                    <div className="recent-balls-strip" ref={ballsStripRef} style={{ padding: '4px 0 8px' }}>
                        {innings.balls.length === 0 ? (
                            <p style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.2)', fontStyle: 'italic' }}>Waiting for first ball...</p>
                        ) : (
                            innings.balls.slice(-24).map((ball, idx) => (
                                <div key={idx} className="ball-circle" style={{
                                    backgroundColor: ball.isWicket ? 'var(--error)' : (ball.runs === 4 ? 'rgba(76, 175, 80, 0.2)' : (ball.runs === 6 ? 'rgba(33, 150, 243, 0.2)' : 'rgba(255,255,255,0.05)')),
                                    color: ball.isWicket || ball.runs === 4 || ball.runs === 6 ? 'white' : 'var(--text-primary)'
                                }}>
                                    {ball.isWicket ? 'W' : (ball.extraType && ball.extraType !== 'NONE' ? `${ball.runs}${ball.extraType.toLowerCase()}` : ball.runs)}
                                </div>
                            ))
                        )}
                    </div>
                </div>

                <Card style={{ marginBottom: '0.75rem', background: 'var(--surface-light)', padding: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', margin: 0 }}>Current Bowler</p>
                            <h4 style={{ margin: '2px 0 0', fontSize: '0.9rem' }}>{bowler ? bowler.name : 'No Bowler'}</h4>
                        </div>
                        <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <Button
                                variant="secondary"
                                onClick={() => setBowlerSelector(true)}
                                style={{ padding: '2px 8px', fontSize: '0.65rem', height: 'auto', width: 'auto' }}
                            >
                                Change
                            </Button>
                            <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', margin: 0 }}>
                                {bowler ? `${bowler.wickets}-${bowler.runs} (${bowler.overs})` : '-'}
                            </p>
                        </div>
                    </div>
                </Card>
            </div>

            {/* 2. BOTTOM SECTION: Flexible Action Keypad */}
            <div className="action-keypad-area" style={{
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-start',
                padding: '0.5rem 0'
            }}>
                <div className="action-grid-wrapper" style={{ position: 'relative' }}>
                    {!innings.currentBowlerId && (
                        <div style={{
                            position: 'absolute',
                            top: 0, left: 0, right: 0, bottom: 0,
                            zIndex: 10,
                            background: 'rgba(0,0,0,0.6)',
                            backdropFilter: 'blur(4px)',
                            borderRadius: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}>
                            <Button onClick={() => setBowlerSelector(true)}>Select Bowler</Button>
                        </div>
                    )}
                    <div className="action-grid" style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: '6px',
                        opacity: (!innings.currentBowlerId || match.status === 'COMPLETED') ? 0.3 : 1,
                    }}>
                        {[
                            { label: '0', val: 0 },
                            { label: '1', val: 1 },
                            { label: '2', val: 2 },
                            { label: '3', val: 3 },
                            { label: '4', val: 4 },
                            { label: '6', val: 6 },
                            { label: 'WD', val: 'WD' },
                            { label: 'NB', val: 'NB' },
                            { label: 'Wicket', val: 'WICKET' }
                        ].map((btn) => {
                            const val = btn.val;
                            const isExtra = val === 'WD' || val === 'NB';
                            const isWicket = val === 'WICKET';
                            const isRun = typeof val === 'number';

                            const isPrimary = isRun && [1, 4, 6].includes(val);

                            return (
                                <Button
                                    key={val}
                                    onClick={() => {
                                        if (isExtra) setExtraSelector(val);
                                        else if (isWicket) handleAddBall(0, 'NONE', true);
                                        else handleAddBall(val);
                                    }}
                                    variant={isPrimary ? "primary" : "secondary"}
                                    style={{
                                        height: '42px',
                                        fontSize: (isExtra || isWicket) ? '0.75rem' : '1.1rem',
                                        borderRadius: '8px',
                                        background: isWicket ? 'var(--error)' : (isPrimary ? 'var(--primary)' : 'rgba(255,255,255,0.08)'),
                                        border: (isPrimary || isWicket) ? 'none' : '1px solid var(--glass-border)',
                                        color: isWicket ? 'white' : 'var(--text-primary)',
                                        padding: '0 4px',
                                        fontWeight: isRun ? 'bold' : 'normal'
                                    }}
                                >
                                    {btn.label}
                                </Button>
                            );
                        })}

                        <div style={{ gridColumn: 'span 3', display: 'flex', gap: '8px' }}>
                            <Button
                                variant="secondary"
                                onClick={undoLastBall}
                                disabled={!canUndo || match.status === 'COMPLETED'}
                                style={{
                                    flex: 1,
                                    height: '42px',
                                    borderRadius: '12px',
                                    opacity: (canUndo && match.status !== 'COMPLETED') ? 1 : 0.5,
                                    backgroundColor: 'rgba(255,255,255,0.05)',
                                    fontSize: '0.85rem'
                                }}
                            >
                                Undo
                            </Button>

                            {match.status === 'LIVE' && (
                                <Button
                                    variant="secondary"
                                    onClick={async () => {
                                        if (window.confirm("Abandon match?")) {
                                            const { matchesDB } = await import('../utils/db');
                                            const updatedMatch = { ...match, status: 'COMPLETED', result: 'No Result (Abandoned)', winnerId: 'NO_RESULT', winnerName: 'No Result' };
                                            if (onUpdateMatch) onUpdateMatch(updatedMatch);
                                            await matchesDB.save(updatedMatch);
                                        }
                                    }}
                                    style={{
                                        flex: 1,
                                        height: '42px',
                                        fontSize: '0.75rem',
                                        color: 'var(--accent)',
                                        border: '1px solid rgba(255, 171, 0, 0.3)',
                                        background: 'transparent'
                                    }}
                                >
                                    Abandon
                                </Button>
                            )}
                        </div>
                    </div>
                </div>

                {match.status === 'COMPLETED' && (
                    <p style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '1rem' }}>
                        Match is completed (Scoring locked)
                    </p>
                )}
            </div>

            {/* Extra Selector Overlay */}
            {extraSelector && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '15px' }} onClick={() => setExtraSelector(null)}>
                    <Card style={{ width: '100%', maxWidth: '280px', background: 'var(--surface-light)', padding: '15px' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ textAlign: 'center', marginBottom: '1rem', fontSize: '1.1rem' }}>{extraSelector === 'WD' ? 'Wide Ball' : 'No Ball'} runs</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                            {(extraSelector === 'WD' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 6]).map(r => (
                                <Button key={`ext-${r}`} onClick={() => handleExtraSelect(r)} style={{ height: '34px', fontSize: '0.85rem', padding: '0' }}>+{r}</Button>
                            ))}
                        </div>
                        <Button variant="secondary" onClick={() => setExtraSelector(null)} style={{ margin: '1rem auto 0', display: 'block', width: 'auto', padding: '6px 20px', fontSize: '0.85rem' }}>Cancel</Button>
                    </Card>
                </div>
            )}

            {/* Batsman Selector Overlay */}
            {batsmanSelector && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }} onClick={() => setBatsmanSelector(null)}>
                    <Card style={{ width: '100%', maxWidth: '350px', background: 'var(--surface-light)' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ textAlign: 'center', marginBottom: '1.5rem' }}>Select {batsmanSelector === 'striker' ? 'Striker' : 'Non-Striker'}</h3>
                        <div style={{ display: 'grid', gap: '10px', maxHeight: '300px', overflowY: 'auto' }}>
                            {availablePlayers.map(p => (
                                <Button key={p.id} onClick={() => handlePlayerSelect(p.id)} variant="secondary" style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '15px' }}>{p.name}</Button>
                            ))}
                        </div>
                    </Card>
                </div>
            )}

            {/* Bowler Selector Overlay */}
            {bowlerSelector && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }} onClick={() => setBowlerSelector(false)}>
                    <Card style={{ width: '100%', maxWidth: '350px', background: 'var(--surface-light)' }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ textAlign: 'center', marginBottom: '1.5rem' }}>Select Bowler</h3>
                        <div style={{ display: 'grid', gap: '10px', maxHeight: '300px', overflowY: 'auto' }}>
                            {getResolvedPlayers(bowlingTeam).filter(p => p.id !== (innings.balls.length > 0 && innings.totalBalls % 6 === 0 ? innings.balls[innings.balls.length - 1].bowlerId : null)).map(p => (
                                <Button key={p.id} onClick={() => handleBowlerSelect(p.id)} variant="secondary" style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '15px' }}>{p.name}</Button>
                            ))}
                        </div>
                    </Card>
                </div>
            )}

            {match.isFirstInningsComplete && match.currentInningsIndex === 0 && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.9)', backdropFilter: 'blur(10px)', zIndex: 3000, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem', textAlign: 'center' }}>
                    <h2 style={{ color: 'var(--primary)', marginBottom: '1rem' }}>First Innings Complete</h2>
                    <h1 style={{ fontSize: '4rem', margin: 0 }}>{innings.totalRuns}/{innings.totalWickets}</h1>
                    <Card style={{ margin: '2rem 0', background: 'var(--surface-light)', width: '100%', maxWidth: '300px' }}>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Target</p>
                        <h2 style={{ fontSize: '2.5rem', margin: '0.5rem 0' }}>{innings.totalRuns + 1}</h2>
                    </Card>
                    <Button onClick={startSecondInnings} style={{ width: '100%', maxWidth: '300px', padding: '1.2rem', fontSize: '1.2rem' }}>Start Second Innings</Button>
                </div>
            )}
        </div>
    );
};
