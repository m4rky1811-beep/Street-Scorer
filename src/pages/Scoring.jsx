import React from 'react';
import { useScoreboard } from '../hooks/useScoreboard';
import { Button, Card } from '../components/Common';
import { usePlayerMap } from '../hooks/usePlayers';

export const ScoringDashboard = ({ initialMatch, onUpdateMatch }) => {
    const { match, addBall, undoLastBall, canUndo, startSecondInnings, setBatsman, setBowler, swapBatsmen } = useScoreboard(initialMatch, onUpdateMatch);
    const ballsStripRef = React.useRef(null);

    const [extraSelector, setExtraSelector] = React.useState(null);
    const [batsmanSelector, setBatsmanSelector] = React.useState(null);
    const [bowlerSelector, setBowlerSelector] = React.useState(false);
    const [activeAnimation, setActiveAnimation] = React.useState(null);
    const [pulseScore, setPulseScore] = React.useState(false);
    const { resolvePlayers } = usePlayerMap();

    const getResolvedPlayers = (team) => resolvePlayers(team?.players);
    const innings = match?.innings?.[match?.currentInningsIndex ?? 0];
    const currentBattingTeam = innings
        ? (innings.battingTeamId === match.teamA?.id ? match.teamA : match.teamB)
        : null;
    const totalPlayers = currentBattingTeam?.players?.length || 0;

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
    const matchup = `${match.teamA?.name || 'Team A'} vs ${match.teamB?.name || 'Team B'}`;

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

    const bowlingTeam = innings.bowlingTeamId === match.teamA?.id ? match.teamA : match.teamB;

    return (
        <div className="scoring-dashboard neo-scoreboard">
            {activeAnimation && (
                <div className="event-overlay">
                    <div className={`event-text ${activeAnimation.type.toLowerCase()} animate-${activeAnimation.type.toLowerCase()}`}>
                        {activeAnimation.type}
                    </div>
                </div>
            )}

            <div className={`neo-hero ${pulseScore ? 'pulse-animation' : ''} ${activeAnimation ? `feedback-${activeAnimation.type.toLowerCase()}` : ''}`}>
                <div className="neo-hero-row">
                    <p className="neo-matchup">{matchup}</p>
                    <span className="neo-live-pill">T20 - LIVE</span>
                </div>

                <div className="neo-score-line">
                    <span className="score-runs">{innings.totalRuns}</span>
                    <span className="score-sep">/</span>
                    <span className="score-wickets">{innings.totalWickets}</span>
                </div>

                <div className="neo-metrics">
                    <div>
                        <p className="neo-metric-value">{overStr}</p>
                        <p className="neo-metric-label">OVERS</p>
                    </div>
                    <div>
                        <p className="neo-metric-value">{crr}</p>
                        <p className="neo-metric-label">CRR</p>
                    </div>
                    <div>
                        <p className="neo-metric-value">{isSecondInnings ? runsNeeded : '-'}</p>
                        <p className="neo-metric-label">NEED</p>
                    </div>
                    <div>
                        <p className="neo-metric-value">{partnershipRuns}</p>
                        <p className="neo-metric-label">P SHIP</p>
                    </div>
                </div>
            </div>

            <div className="recent-balls-parent neo-balls-wrap">
                <div className="recent-balls-strip neo-balls-strip" ref={ballsStripRef}>
                    {innings.balls.length === 0 ? (
                        <p className="neo-empty">Waiting for first ball...</p>
                    ) : (
                        innings.balls.slice(-24).map((ball, idx) => (
                            <div
                                key={idx}
                                className={`ball-circle neo-ball ${ball.isWicket ? 'neo-ball-w' : ''} ${ball.runs === 4 ? 'neo-ball-4' : ''} ${ball.runs === 6 ? 'neo-ball-6' : ''}`}
                            >
                                {ball.isWicket ? 'W' : (ball.extraType && ball.extraType !== 'NONE' ? `${ball.runs}${ball.extraType.toLowerCase()}` : ball.runs)}
                            </div>
                        ))
                    )}
                </div>
            </div>

            <div className="neo-batters">
                <Card className={`neo-player-card ${innings.strikerId ? 'active-player' : 'inactive-player'}`} onClick={() => !innings.strikerId && setBatsmanSelector('striker')}>
                    <p className="neo-player-label">STRIKER *</p>
                    <p className="neo-player-name">{striker ? striker.name : 'Select Striker'}</p>
                    <p className="neo-player-main">{striker ? `${striker.runs} (${striker.balls})` : '-'}</p>
                </Card>

                <Button
                    variant="secondary"
                    onClick={swapBatsmen}
                    disabled={!innings.strikerId || !innings.nonStrikerId || match.status === 'COMPLETED'}
                    className="neo-swap-btn"
                >
                    <span className="neo-swap-icon">&#8646;</span>
                </Button>

                <Card className={`neo-player-card ${innings.nonStrikerId ? (innings.strikerId ? 'inactive-player' : '') : ''}`} onClick={() => !innings.nonStrikerId && setBatsmanSelector('nonStriker')}>
                    <p className="neo-player-label">NON-STRIKER</p>
                    <p className="neo-player-name">{nonStriker ? nonStriker.name : 'Select Non-Striker'}</p>
                    <p className="neo-player-main">{nonStriker ? `${nonStriker.runs} (${nonStriker.balls})` : '-'}</p>
                </Card>
            </div>

            <Card className="neo-bowler-card">
                <div>
                    <p className="neo-player-label">BOWLING</p>
                    <p className="neo-player-name">{bowler ? bowler.name : 'No Bowler'}</p>
                    <p className="neo-player-main">{bowler ? `${bowler.wickets}-${bowler.runs}-${bowler.overs}` : '-'}</p>
                </div>
                <div className="neo-bowler-side">
                    {isSecondInnings && match.status === 'LIVE' && runsNeeded > 0 && ballsRemaining > 0 && (
                        <p className="neo-rrr">RRR {reqRate}</p>
                    )}
                    <Button variant="secondary" onClick={() => setBowlerSelector(true)} className="neo-change-btn">CHANGE</Button>
                </div>
            </Card>

            <div className="action-grid-wrapper neo-keypad-wrap">
                {!innings.currentBowlerId && (
                    <div className="neo-overlay-blocker">
                        <Button onClick={() => setBowlerSelector(true)}>Select Bowler</Button>
                    </div>
                )}

                <div className="action-grid neo-keypad">
                    {[
                        { label: '0', val: 0 },
                        { label: '1', val: 1 },
                        { label: '2', val: 2 },
                        { label: '3', val: 3 },
                        { label: '4', val: 4 },
                        { label: '6', val: 6 },
                        { label: 'WD', val: 'WD' },
                        { label: 'NB', val: 'NB' },
                        { label: 'OUT', val: 'WICKET' }
                    ].map((btn) => {
                        const val = btn.val;
                        const isExtra = val === 'WD' || val === 'NB';
                        const isWicket = val === 'WICKET';
                        const isRun = typeof val === 'number';
                        const isBoundary = isRun && (val === 4 || val === 6);

                        return (
                            <Button
                                key={btn.label}
                                onClick={() => {
                                    if (isExtra) setExtraSelector(val);
                                    else if (isWicket) handleAddBall(0, 'NONE', true);
                                    else handleAddBall(val);
                                }}
                                variant="secondary"
                                className={`neo-key-btn ${isBoundary ? 'neo-key-boundary' : ''} ${isWicket ? 'neo-key-out' : ''} ${isExtra ? 'neo-key-extra' : ''}`}
                                style={{ opacity: (!innings.currentBowlerId || match.status === 'COMPLETED') ? 0.4 : 1 }}
                            >
                                {btn.label}
                            </Button>
                        );
                    })}
                </div>
            </div>

            <div className="neo-bottom-actions">
                <Button
                    variant="secondary"
                    onClick={undoLastBall}
                    disabled={!canUndo || match.status === 'COMPLETED'}
                    className="neo-bottom-btn"
                >
                    Undo
                </Button>

                {match.status === 'LIVE' && (
                    <Button
                        variant="secondary"
                        onClick={async () => {
                            if (window.confirm('Abandon match?')) {
                                const { matchesDB } = await import('../utils/db');
                                const updatedMatch = { ...match, status: 'COMPLETED', result: 'No Result (Abandoned)', winnerId: 'NO_RESULT', winnerName: 'No Result' };
                                if (onUpdateMatch) onUpdateMatch(updatedMatch);
                                await matchesDB.save(updatedMatch);
                            }
                        }}
                        className="neo-bottom-btn neo-bottom-warning"
                    >
                        Abandon
                    </Button>
                )}
            </div>

            {match.status === 'COMPLETED' && (
                <p style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '1rem' }}>
                    Match is completed (Scoring locked)
                </p>
            )}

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
