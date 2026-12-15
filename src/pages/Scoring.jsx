import React from 'react';
import { useScoreboard } from '../hooks/useScoreboard';
import { Button, ConfirmDialog } from '../components/Common';
import { usePlayerMap } from '../hooks/usePlayers';
import { calculateWinProbability } from '../utils/matchInsights';
import { useBackHandler } from '../utils/backNavigation';

const WICKET_OPTIONS = [
    { label: 'Bowled', value: 'BOWLED' },
    { label: 'Caught', value: 'CAUGHT' },
    { label: 'LBW', value: 'LBW' },
    { label: 'Stumped', value: 'STUMPED' },
    { label: 'Run Out', value: 'RUN_OUT' },
    { label: 'Hit Wicket', value: 'HIT_WICKET' },
    { label: 'Obstructing', value: 'OBSTRUCTING_FIELD' }
];

const LEGAL_WICKETS_BY_EXTRA = {
    WD: new Set(['STUMPED', 'RUN_OUT', 'HIT_WICKET', 'OBSTRUCTING_FIELD']),
    NB: new Set(['RUN_OUT', 'OBSTRUCTING_FIELD']),
    BY: new Set(['RUN_OUT', 'OBSTRUCTING_FIELD']),
    LB: new Set(['RUN_OUT', 'OBSTRUCTING_FIELD'])
};

const FREE_HIT_WICKETS = new Set(['RUN_OUT', 'OBSTRUCTING_FIELD']);

const getAllowedWicketOptions = (extraType = 'NONE', isFreeHit = false) => {
    const extraAllowed = LEGAL_WICKETS_BY_EXTRA[extraType] || null;
    return WICKET_OPTIONS.filter((opt) => {
        if (isFreeHit && !FREE_HIT_WICKETS.has(opt.value)) return false;
        if (extraAllowed && !extraAllowed.has(opt.value)) return false;
        return true;
    });
};

export const ScoringDashboard = ({ initialMatch, onUpdateMatch }) => {
    const { match, addBall, undoLastBall, canUndo, startSecondInnings, setBatsman, setBowler, swapBatsmen } = useScoreboard(initialMatch, onUpdateMatch);
    const ballsStripRef = React.useRef(null);


    const [batsmanSelector, setBatsmanSelector] = React.useState(null);
    const [bowlerSelector, setBowlerSelector] = React.useState(false);
    const [activeAnimation, setActiveAnimation] = React.useState(null);
    const [pulseScore, setPulseScore] = React.useState(false);
    const [keypadMode, setKeypadMode] = React.useState('STANDARD'); // 'STANDARD', 'WD', 'NB', 'BY', 'LB'
    const [pendingWicketPrompt, setPendingWicketPrompt] = React.useState(null);
    const [pendingNbPrompt, setPendingNbPrompt] = React.useState(null);
    const [wicketPickerOpen, setWicketPickerOpen] = React.useState(false);
    const [wicketTrigger, setWicketTrigger] = React.useState(null);
    const [wicketExtraPrompt, setWicketExtraPrompt] = React.useState(null);
    const [abandonConfirmOpen, setAbandonConfirmOpen] = React.useState(false);
    const [isAbandoning, setIsAbandoning] = React.useState(false);

    const inningsForBack = match?.innings?.[match?.currentInningsIndex ?? 0];
    const hasDismissibleModal = Boolean(
        pendingWicketPrompt
        || pendingNbPrompt
        || wicketExtraPrompt
        || wicketPickerOpen
        || (batsmanSelector && inningsForBack?.strikerId && inningsForBack?.nonStrikerId)
        || (bowlerSelector && inningsForBack?.currentBowlerId)
    );

    useBackHandler(hasDismissibleModal, () => {
        if (wicketExtraPrompt) {
            setWicketExtraPrompt(null);
            return true;
        }
        if (wicketPickerOpen) {
            setWicketPickerOpen(false);
            setWicketTrigger(null);
            return true;
        }
        if (pendingWicketPrompt) {
            setPendingWicketPrompt(null);
            return true;
        }
        if (pendingNbPrompt) {
            setPendingNbPrompt(null);
            return true;
        }
        if (batsmanSelector && inningsForBack?.strikerId && inningsForBack?.nonStrikerId) {
            setBatsmanSelector(null);
            return true;
        }
        if (bowlerSelector && inningsForBack?.currentBowlerId) {
            setBowlerSelector(false);
            return true;
        }
        return false;
    });

    const { resolvePlayer, resolvePlayers, ensurePlayersLoaded } = usePlayerMap();
    const lastActionTime = React.useRef(0);
    const cooldownTimerRef = React.useRef(null);
    const [cooldownNotice, setCooldownNotice] = React.useState(false);

    React.useEffect(() => {
        return () => {
            if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
        };
    }, []);

    React.useEffect(() => {
        if (!match) return;
        const rosterRefs = [
            ...(match.teamA?.players || []),
            ...(match.teamB?.players || [])
        ];
        if (ensurePlayersLoaded && rosterRefs.length > 0) {
            ensurePlayersLoaded(rosterRefs).catch(() => { });
        }
    }, [match?.id, match, ensurePlayersLoaded]);

    const getResolvedPlayers = (team) => resolvePlayers(team?.players, team?.playerNames);
    const getStatDisplayName = (stat, team) => {
        if (!stat) return '';
        if (stat.name && stat.name !== 'Unknown') return stat.name;
        return resolvePlayer(stat.id, team?.playerNames)?.name || stat.name || 'Unknown';
    };
    const innings = match?.innings?.[match?.currentInningsIndex ?? 0];
    const isFreeHit = Boolean(innings?.isFreeHit);
    const currentBattingTeam = innings
        ? (innings.battingTeamId === match.teamA?.id ? match.teamA : match.teamB)
        : null;
    const totalPlayers = currentBattingTeam
        ? (Array.isArray(currentBattingTeam.playingXI) && currentBattingTeam.playingXI.length > 0
            ? Math.min(currentBattingTeam.playingXI.length, 11)
            : Array.isArray(currentBattingTeam.selectedXI) && currentBattingTeam.selectedXI.length > 0
                ? Math.min(currentBattingTeam.selectedXI.length, 11)
                : Math.min(currentBattingTeam.players?.length || 0, 11))
        : 0;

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

    if (totalPlayers < 2) {
        return (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', maxWidth: '420px', margin: '0 auto' }}>
                <div className="glass-card" style={{ padding: '1.5rem' }}>
                    <h3 style={{ margin: '0 0 0.5rem' }}>Invalid Batting Lineup</h3>
                    <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                        This match cannot continue scoring because {currentBattingTeam.name || 'the batting team'} has fewer than 2 players in its lineup.
                    </p>
                </div>
            </div>
        );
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

    // Group deliveries into overs (6 legal balls each; WD and NB do not count as legal deliveries)
    const recentOverGroups = (() => {
        const groups = [];
        let current = [];
        let legalInOver = 0;
        (innings.balls || []).forEach((ball, index) => {
            current.push({ ball, index });
            const isLegal = ball.extraType !== 'WD' && ball.extraType !== 'NB';
            if (isLegal) {
                legalInOver += 1;
                if (legalInOver === 6) {
                    groups.push(current);
                    current = [];
                    legalInOver = 0;
                }
            }
        });
        if (current.length > 0) groups.push(current);
        return groups.slice(-4);
    })();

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
            setCooldownNotice(true);
            if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
            cooldownTimerRef.current = setTimeout(() => setCooldownNotice(false), 900);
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
        addBall(runs, extra, isWicket, wicketType, wicketMeta, isNextFreeHit);

        if (isWicket) triggerAnimation('WICKET');
        else if (runs === 4 && extra === 'NONE') triggerAnimation('FOUR');
        else if (runs === 6 && extra === 'NONE') triggerAnimation('SIX');
    };

    const initiateWicketFlow = (extra = 'NONE') => {
        if (!innings || !innings.currentBowlerId || match.status === 'COMPLETED') return;
        setWicketTrigger({ runs: 0, extra });
        setWicketPickerOpen(true);
    };

    const openWicketExtraPrompt = (type, runs, extra) => {
        const defaultFielderId = fieldingPlayers[0]?.id || '';
        const defaultAssistId = fieldingPlayers[1]?.id || defaultFielderId;
        const defaultDismissedId = type === 'RUN_OUT' ? (innings?.strikerId || innings?.nonStrikerId || '') : '';
        setWicketExtraPrompt({
            type,
            runs,
            extra,
            fielderId: defaultFielderId,
            assistId: defaultAssistId,
            dismissedPlayerId: defaultDismissedId
        });
    };

    const WICKET_TYPES_WITH_FIELDER = new Set(['CAUGHT', 'RUN_OUT', 'STUMPED']);

    const handleWicketSelection = (type) => {
        if (!wicketTrigger) return;
        const { runs, extra } = wicketTrigger;
        const allowed = getAllowedWicketOptions(extra, isFreeHit);
        if (!allowed.some((opt) => opt.value === type)) return;
        setWicketPickerOpen(false);
        setWicketTrigger(null);
        if (WICKET_TYPES_WITH_FIELDER.has(type)) {
            openWicketExtraPrompt(type, runs, extra);
            return;
        }
        handleAddBall(runs, extra, true, type, null, { ignoreFreeHitPrompt: isFreeHit });
    };

    const handleWicketExtraConfirm = () => {
        if (!wicketExtraPrompt) return;
        const { runs, extra, type, fielderId, assistId, dismissedPlayerId } = wicketExtraPrompt;
        if (type === 'RUN_OUT' && !dismissedPlayerId && (innings?.strikerId || innings?.nonStrikerId)) {
            return;
        }
        const meta = {};
        if (fielderId) meta.fielderId = fielderId;
        if (type === 'RUN_OUT' && assistId) meta.assistId = assistId;
        if (type === 'RUN_OUT' && dismissedPlayerId) meta.dismissedPlayerId = dismissedPlayerId;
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
                <div className={`neo-hero ${pulseScore ? 'pulse-animation' : ''} ${activeAnimation ? `feedback-${activeAnimation.type.toLowerCase()}` : ''}`}>
                    <div className="neo-hero-row neo-score-header">
                        <div className="neo-score-matchup">
                            <button aria-label="Return to home" onClick={() => window.location.reload()} className="neo-home-btn">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                            </button>
                            <p className="neo-matchup">{matchup}</p>
                        </div>
                        <div className="neo-score-badges">
                            {isFreeHit && (
                                <span className="neo-live-pill neo-free-hit">FREE HIT</span>
                            )}
                            <span className="neo-live-pill neo-live-status">LIVE</span>
                        </div>
                    </div>

                    <div className="neo-score-line">
                        <div className="neo-total-score">
                            <span className="score-runs">{innings.totalRuns}</span>
                            <span className="score-sep">/</span>
                            <span className="score-wickets">{innings.totalWickets}</span>
                        </div>
                        <div className="neo-over-readout">
                            <p className="neo-metric-value">
                                {overStr}
                                {match.oversPerInnings ? <span className="neo-over-max"> / {match.oversPerInnings}</span> : null}
                            </p>
                            <p className="neo-metric-label">OVERS</p>
                        </div>
                    </div>

                    <div className="neo-score-stats">
                        <div className="neo-score-stat"><span className="neo-metric-label">CRR</span><span className="neo-metric-value">{crr}</span></div>
                        {isSecondInnings && <div className="neo-score-stat"><span className="neo-metric-label">TARGET</span><span className="neo-metric-value">{targetScore}</span></div>}
                        {isSecondInnings && <div className="neo-score-stat"><span className="neo-metric-label">NEED</span><span className="neo-metric-value">{runsNeeded}</span></div>}
                        {isSecondInnings && ballsRemaining > 0 && <div className="neo-score-stat"><span className="neo-metric-label">RRR</span><span className="neo-metric-value">{reqRate}</span></div>}
                    </div>

                    <div className="neo-win-projection">
                        <div className="neo-win-labels">
                            <span className="neo-metric-label">{winProbability.phaseLabel}</span>
                            <span className="neo-win-percentages">
                                <span>{match.teamA?.name}: {winProbability.teamA.toFixed(0)}%</span>
                                <span>{match.teamB?.name}: {winProbability.teamB.toFixed(0)}%</span>
                            </span>
                        </div>
                        <div className="neo-win-bar" aria-label={`${match.teamA?.name} ${winProbability.teamA.toFixed(0)} percent, ${match.teamB?.name} ${winProbability.teamB.toFixed(0)} percent`}>
                            <div className="neo-win-bar-a" style={{ width: `${winProbability.teamA}%` }} />
                            <div className="neo-win-bar-b" style={{ width: `${winProbability.teamB}%` }} />
                        </div>
                    </div>
                </div>

                <div className="recent-balls-parent neo-balls-wrap">
                    <div className="recent-balls-strip neo-balls-strip" ref={ballsStripRef}>
                        {recentOverGroups.length === 0 ? (
                            <p className="neo-empty">Waiting for first ball...</p>
                        ) : (
                            recentOverGroups.map((overBalls, groupIdx) => (
                                <React.Fragment key={groupIdx}>
                                    {groupIdx > 0 && <span className="neo-over-divider" aria-hidden="true" />}
                                    <div className="neo-over-group">
                                        {overBalls.map(({ ball, index }) => {
                                            const isExtra = ball.extraType && ball.extraType !== 'NONE';
                                            const label = ball.isWicket ? 'W' : (isExtra ? `${ball.runs}${ball.extraType.toLowerCase().charAt(0)}` : ball.runs);
                                            return (
                                                <div
                                                    key={index}
                                                    className={`ball-circle neo-ball ${ball.isWicket ? 'neo-ball-w' : ''} ${!isExtra && ball.runs === 4 ? 'neo-ball-4' : ''} ${!isExtra && ball.runs === 6 ? 'neo-ball-6' : ''} ${isExtra && !ball.isWicket ? 'neo-ball-extra' : ''}`}
                                                >
                                                    {label}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </React.Fragment>
                            ))
                        )}
                    </div>
                </div>

                <div className="neo-player-rows">
                    <div className={`neo-player-row neo-batter-card ${innings.strikerId ? 'active' : ''}`} onClick={() => !innings.strikerId && setBatsmanSelector('striker')}>
                        <div className="neo-batter-top">
                            <span className="neo-row-name">{striker ? getStatDisplayName(striker, currentBattingTeam) : 'Select Striker'}</span>
                            {innings.strikerId && <span className="neo-strike-badge">STRIKE</span>}
                        </div>
                        <div className="neo-batter-bottom">
                            <span className="neo-row-stats">{striker ? `${striker.runs} (${striker.balls})` : '-'}</span>
                            {striker && <span className="neo-batter-meta">{striker.fours || 0}×4 · {striker.sixes || 0}×6</span>}
                        </div>
                    </div>

                    <div className="neo-player-row neo-batter-card neo-batter-inactive" onClick={() => !innings.nonStrikerId && setBatsmanSelector('nonStriker')}>
                        <div className="neo-batter-top">
                            <span className="neo-row-name">{nonStriker ? getStatDisplayName(nonStriker, currentBattingTeam) : 'Select Non-Striker'}</span>
                        </div>
                        <div className="neo-batter-bottom">
                            <span className="neo-row-stats">{nonStriker ? `${nonStriker.runs} (${nonStriker.balls})` : '-'}</span>
                            {nonStriker && <span className="neo-batter-meta">{nonStriker.fours || 0}×4 · {nonStriker.sixes || 0}×6</span>}
                        </div>
                    </div>

                    <div className="neo-partnership-line">
                        Partnership: <strong>{partnershipRuns}</strong> runs ({partnershipBalls} balls)
                    </div>

                    <div className="neo-player-row neo-bowler-row">
                        <div className="neo-bowler-name-group">
                            <span className="neo-bowler-tag">BOWLER</span>
                            <span className="neo-row-name">{bowler ? getStatDisplayName(bowler, bowlingTeam) : 'No Bowler'}</span>
                        </div>
                        <div className="neo-bowler-right">
                            <span className="neo-row-stats">{bowler ? `${bowler.wickets}-${bowler.runs} (${bowler.overs})` : '-'}</span>
                            <Button variant="secondary" onClick={() => setBowlerSelector(true)} className="neo-change-btn">Change</Button>
                        </div>
                    </div>
                </div>
            </div>

            <div className="neo-fixed-bottom">
                {cooldownNotice && (
                    <div
                        role="status"
                        aria-live="polite"
                        style={{
                            textAlign: 'center',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            color: '#f59e0b',
                            background: 'rgba(245, 158, 11, 0.12)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            borderRadius: '8px',
                            padding: '5px 10px',
                            marginBottom: '6px'
                        }}
                    >
                        Please wait a moment before scoring again.
                    </div>
                )}
                <div className="neo-keypad-wrap">
                    {!innings.currentBowlerId && (
                        <div className="neo-overlay-blocker">
                            <Button onClick={() => setBowlerSelector(true)}>Select Bowler</Button>
                        </div>
                    )}

                    <div className="action-grid neo-keypad">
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
                                { label: 'OUT', val: 'WICKET' }
                            ].map((btn) => {
                                const isWicket = btn.val === 'WICKET';
                                const isBoundary = btn.val === 4 || btn.val === 6;
                                const isMode = !!btn.mode;

                                return (
                                    <button
                                        key={btn.label}
                                        type="button"
                                        onClick={() => {
                                            if (isMode) setKeypadMode(btn.mode);
                                            else if (isWicket) initiateWicketFlow();
                                            else handleAddBall(btn.val);
                                        }}
                                        className={`neo-key-btn ${isBoundary ? 'neo-key-boundary' : ''} ${isWicket ? 'neo-key-out' : ''} ${isMode ? 'neo-key-extra-trigger' : ''} ${btn.mode === 'BY' ? 'neo-key-by' : ''} ${btn.mode === 'LB' ? 'neo-key-lb' : ''}`}
                                        style={{ opacity: (!innings.currentBowlerId || match.status === 'COMPLETED') ? 0.4 : 1 }}
                                    >
                                        {btn.label}
                                    </button>
                                );
                            })
                        ) : (
                            // Inline Extra Selection (WD/NB/BY/LB)
                            [
                                ...(keypadMode === 'WD' || keypadMode === 'BY' || keypadMode === 'LB' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 6]).map(r => ({ label: `+${r}`, val: r })),
                                { label: 'OUT', isWicket: true },
                                { label: 'BACK', mode: 'STANDARD' }
                            ].map((btn, i) => (
                                <button
                                    key={i}
                                    type="button"
                                    onClick={() => {
                                        if (btn.mode) setKeypadMode('STANDARD');
                                        else if (btn.isWicket) {
                                            const activeExtra = keypadMode;
                                            setKeypadMode('STANDARD');
                                            initiateWicketFlow(activeExtra);
                                        } else {
                                            handleAddBall(btn.val, keypadMode);
                                            setKeypadMode('STANDARD');
                                        }
                                    }}
                                    className={`neo-key-btn ${btn.mode ? 'neo-key-action' : btn.isWicket ? 'neo-key-out' : 'neo-key-extra'}`}
                                >
                                    {btn.label}
                                </button>
                            ))
                        )}
                    </div>
                </div>

                <div className="neo-bottom-actions">
                    <Button
                        variant="secondary"
                        onClick={undoLastBall}
                        disabled={!canUndo || match.status === 'COMPLETED'}
                        className="neo-bottom-btn neo-bottom-undo"
                    >
                        <span className="neo-bottom-icon" aria-hidden="true">↩</span>
                        <span>UNDO</span>
                    </Button>
                    <Button variant="secondary" onClick={swapBatsmen} className="neo-bottom-btn">
                        <span className="neo-bottom-icon" aria-hidden="true">↔</span>
                        <span>SWAP</span>
                    </Button>
                    <Button variant="secondary" onClick={() => setAbandonConfirmOpen(true)} className="neo-bottom-btn neo-bottom-warning">
                        <span className="neo-bottom-icon" aria-hidden="true">!</span>
                        <span>ABANDON</span>
                    </Button>
                </div>
            </div>

            {match.status === 'COMPLETED' && (
                <p style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '1rem' }}>
                    Match is completed (Scoring locked)
                </p>
            )}

            <ConfirmDialog
                isOpen={abandonConfirmOpen}
                title="Abandon Match"
                message="Are you sure you want to abandon this match? It will be marked as completed with No Result."
                confirmLabel="Abandon Match"
                variant="destructive"
                isProcessing={isAbandoning}
                onCancel={() => setAbandonConfirmOpen(false)}
                onConfirm={async () => {
                    setIsAbandoning(true);
                    try {
                        const { matchesDB } = await import('../utils/db');
                        const updatedMatch = { ...match, status: 'COMPLETED', result: 'No Result (Abandoned)', winnerId: 'NO_RESULT', winnerName: 'No Result', completedAt: Date.now() };
                        if (onUpdateMatch) onUpdateMatch(updatedMatch);
                        await matchesDB.save(updatedMatch);
                        setAbandonConfirmOpen(false);
                    } finally {
                        setIsAbandoning(false);
                    }
                }}
            />

            {/* Custom Free Hit & No-Ball Prompts */}
            {pendingWicketPrompt && (
                <div className="modal-overlay" style={{ background: 'rgba(5, 10, 20, 0.9)', backdropFilter: 'blur(15px)', zIndex: 3000, flexDirection: 'column', gap: '20px' }}>
                    <div className="glass-card" style={{ padding: '24px', textAlign: 'center', width: '90%', maxWidth: '340px' }}>
                        <h2 style={{ color: 'var(--accent)', marginBottom: '12px' }}>FREE HIT ACTIVE!</h2>
                        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '20px' }}>
                            On a Free Hit, batters can only be dismissed via Run Out or Obstructing the Field.
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            <Button
                                onClick={() => handlePendingWicketYes(pendingWicketPrompt.runs, pendingWicketPrompt.extra)}
                                style={{ padding: '12px', fontSize: '0.95rem' }}
                            >
                                Run Out
                            </Button>
                            <Button
                                onClick={() => {
                                    const { runs, extra } = pendingWicketPrompt;
                                    setPendingWicketPrompt(null);
                                    handleAddBall(runs, extra, true, 'OBSTRUCTING_FIELD', null, { skipCooldown: true, ignoreFreeHitPrompt: true });
                                }}
                                style={{ padding: '12px', fontSize: '0.95rem' }}
                            >
                                Obstructing the Field
                            </Button>
                            <Button
                                variant="secondary"
                                onClick={() => setPendingWicketPrompt(null)}
                                style={{ padding: '10px', fontSize: '0.9rem' }}
                            >
                                Cancel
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
                                style={{ flex: 1, padding: '12px', fontSize: '1rem', background: '#10B981', color: 'white' }}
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
                                style={{ flex: 1, padding: '12px', fontSize: '1rem', background: '#EF4444', color: 'white' }}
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
                        <h2 style={{ marginBottom: '8px', fontSize: '1.2rem' }}>How was the wicket taken?</h2>
                        {(isFreeHit || wicketTrigger.extra !== 'NONE') && (
                            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '12px' }}>
                                {isFreeHit
                                    ? 'Free Hit active — only Run Out or Obstructing the Field are permitted.'
                                    : wicketTrigger.extra === 'WD'
                                        ? 'Wide delivery — only legal dismissals on a wide are shown.'
                                        : wicketTrigger.extra === 'NB'
                                            ? 'No-ball delivery — only Run Out or Obstructing are permitted.'
                                            : 'Bye / Leg-bye — only Run Out or Obstructing are permitted.'}
                            </p>
                        )}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
                            {getAllowedWicketOptions(wicketTrigger.extra, isFreeHit).map(option => (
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
                            {wicketExtraPrompt.type === 'RUN_OUT' && (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
                                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                                        Runs Completed
                                    </span>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', width: '100%' }}>
                                        {[0, 1, 2, 3].map(runOption => {
                                            const isSelected = (Number(wicketExtraPrompt.runs) || 0) === runOption;
                                            return (
                                                <Button
                                                    key={runOption}
                                                    type="button"
                                                    variant={isSelected ? 'primary' : 'secondary'}
                                                    onClick={() => setWicketExtraPrompt(prev => ({ ...prev, runs: runOption }))}
                                                    style={{ padding: '10px 6px', fontSize: '0.95rem', fontWeight: 700 }}
                                                >
                                                    {runOption}
                                                </Button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                            {wicketExtraPrompt.type === 'RUN_OUT' && (innings?.strikerId || innings?.nonStrikerId) && (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
                                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                                        Who got run out?
                                    </span>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', width: '100%' }}>
                                        {[
                                            { id: innings?.strikerId, name: striker?.name || 'Striker', role: 'Striker' },
                                            { id: innings?.nonStrikerId, name: nonStriker?.name || 'Non-Striker', role: 'Non-Striker' }
                                        ].filter(b => Boolean(b.id)).map(batter => {
                                            const isSelected = wicketExtraPrompt.dismissedPlayerId === batter.id;
                                            return (
                                                <Button
                                                    key={batter.id}
                                                    type="button"
                                                    variant={isSelected ? 'primary' : 'secondary'}
                                                    onClick={() => setWicketExtraPrompt(prev => ({ ...prev, dismissedPlayerId: batter.id }))}
                                                    style={{ padding: '10px 8px', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'center' }}
                                                >
                                                    <span style={{ fontWeight: 700 }}>{batter.name}</span>
                                                    <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>{batter.role}</span>
                                                </Button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                            {(wicketExtraPrompt.type === 'CAUGHT' || wicketExtraPrompt.type === 'RUN_OUT' || wicketExtraPrompt.type === 'STUMPED') && (
                                <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                    {wicketExtraPrompt.type === 'STUMPED' ? 'Keeper' : 'Fielder'}
                                    <select
                                        value={wicketExtraPrompt.fielderId || ''}
                                        onChange={(e) => setWicketExtraPrompt(prev => ({ ...prev, fielderId: e.target.value }))}
                                        style={{ marginTop: '4px', width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--card-bg)', color: 'var(--text-primary)' }}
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
                                        style={{ marginTop: '4px', width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--card-bg)', color: 'var(--text-primary)' }}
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
                <div className="modal-overlay" onClick={() => setBatsmanSelector(null)}>
                    <div className="modal-content glass-card neo-selector-modal" onClick={e => e.stopPropagation()} style={{ padding: '16px' }}>
                        <h3 className="neo-row-name" style={{ marginBottom: '12px', textAlign: 'center' }}>Select {batsmanSelector === 'striker' ? 'Striker' : 'Non-Striker'}</h3>
                        <div className="team-grid neo-selector-options">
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
                <div className="modal-overlay" onClick={() => setBowlerSelector(false)}>
                    <div className="modal-content glass-card neo-selector-modal" onClick={e => e.stopPropagation()} style={{ padding: '16px' }}>
                        <h3 className="neo-row-name" style={{ marginBottom: '12px', textAlign: 'center' }}>Select Bowler</h3>
                        <div className="team-grid neo-selector-options">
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
                        <p className="neo-metric-label" style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{match.result}</p>
                    </div>
                    <Button onClick={() => window.location.reload()} className="btn-block" style={{ maxWidth: '280px' }}>Close Scoreboard</Button>
                </div>
            )}
        </div>
    );
};
