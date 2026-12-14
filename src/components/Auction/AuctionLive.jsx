import React, { useEffect, useMemo, useRef, useState } from 'react';
import { matchesDB } from '../../utils/db';
import { fetchPublicMatches } from '../../utils/syncService';
import { computeCareerStatsFromMatches } from '../../utils/playerStats';
import { Button, Card, TeamAvatar } from '../Common';
import { useToast } from '../Feedback';
import './AuctionLive.css';

const INCREMENT_OPTIONS = [100, 250, 500, 1000];
const TIMER_PRESETS = [15, 30, 45, 60];

export const AuctionLive = ({ auction, onUpdate, onUndo, onFinish }) => {
    const { teams = [], players = [], currentPlayerIndex = 0, config = {} } = auction;
    const currentPlayer = players[currentPlayerIndex];
    const playerBasePrice = Number(currentPlayer?.basePrice ?? config.basePrice ?? 0) || 0;

    const [currentBid, setCurrentBid] = useState(playerBasePrice);
    const [highestBidderIndex, setHighestBidderIndex] = useState(null);
    const [selectedTeamIndex, setSelectedTeamIndex] = useState(teams.length > 0 ? 0 : null);
    const [bidStack, setBidStack] = useState([]);
    const [showConfetti, setShowConfetti] = useState(false);
    const [isCommitting, setIsCommitting] = useState(false);

    // Optional countdown timer
    const [timerDuration, setTimerDuration] = useState(30);
    const [secondsLeft, setSecondsLeft] = useState(30);
    const [timerRunning, setTimerRunning] = useState(false);

    // Career stats from eligible matches
    const [allMatches, setAllMatches] = useState([]);

    const { showToast } = useToast();
    const soldTimeoutRef = useRef(null);
    const confettiTimeoutRef = useRef(null);
    const isCommittingRef = useRef(false);
    const timerDurationRef = useRef(timerDuration);

    useEffect(() => {
        timerDurationRef.current = timerDuration;
    }, [timerDuration]);

    // Load eligible matches once for accurate career stats on registered players
    useEffect(() => {
        let active = true;
        const loadMatches = async () => {
            try {
                const localMatches = await matchesDB.getAll().catch(() => []);
                let publicMatches = [];
                try {
                    publicMatches = await fetchPublicMatches();
                } catch {
                    publicMatches = [];
                }
                const byId = new Map();
                [...(Array.isArray(publicMatches) ? publicMatches : []), ...(Array.isArray(localMatches) ? localMatches : [])]
                    .forEach((m) => {
                        if (m?.id) byId.set(m.id, m);
                    });
                if (active) {
                    setAllMatches(Array.from(byId.values()));
                }
            } catch {
                if (active) setAllMatches([]);
            }
        };
        loadMatches();
        return () => { active = false; };
    }, []);

    // Cleanup pending timeouts on unmount
    useEffect(() => {
        return () => {
            if (soldTimeoutRef.current) clearTimeout(soldTimeoutRef.current);
            if (confettiTimeoutRef.current) clearTimeout(confettiTimeoutRef.current);
        };
    }, []);

    // Reset per-player local bidding & timer state when active player changes (including Undo/Nav)
    useEffect(() => {
        const nextBase = Number(players[currentPlayerIndex]?.basePrice ?? config.basePrice ?? 0) || 0;
        setCurrentBid(nextBase);
        setHighestBidderIndex(null);
        setSelectedTeamIndex(teams.length > 0 ? 0 : null);
        setBidStack([]);
        setIsCommitting(false);
        isCommittingRef.current = false;
        setTimerRunning(false);
        setSecondsLeft(timerDurationRef.current);
    }, [currentPlayerIndex, currentPlayer?.id, config.basePrice, teams.length, players]);

    // Client-side countdown interval (expiry never auto-sells)
    useEffect(() => {
        if (!timerRunning) return undefined;
        const interval = setInterval(() => {
            setSecondsLeft((prev) => {
                if (prev <= 1) {
                    setTimerRunning(false);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(interval);
    }, [timerRunning]);

    const playerStats = useMemo(() => {
        if (!currentPlayer) return { matches: 0, runs: 0, wickets: 0 };

        if (allMatches.length > 0 && currentPlayer.id && currentPlayer.isRegistered !== false) {
            const { stats } = computeCareerStatsFromMatches(allMatches, currentPlayer.id);
            if (stats.matches > 0 || stats.batting.runs > 0 || stats.bowling.wickets > 0) {
                return {
                    matches: stats.matches || 0,
                    runs: stats.batting?.runs || 0,
                    wickets: stats.bowling?.wickets || 0
                };
            }
        }

        const storedBatting = currentPlayer.stats?.batting;
        const storedBowling = currentPlayer.stats?.bowling;
        return {
            matches: currentPlayer.stats?.matches ?? Math.max(storedBatting?.innings || 0, storedBowling?.innings || 0),
            runs: storedBatting?.runs || 0,
            wickets: storedBowling?.wickets || 0
        };
    }, [allMatches, currentPlayer]);

    const auctionCounts = useMemo(() => {
        let sold = 0;
        let unsold = 0;
        players.forEach((p, idx) => {
            if (p.status === 'SOLD') sold += 1;
            else if (idx < currentPlayerIndex && p.status === 'UNSOLD') unsold += 1;
        });
        const remaining = Math.max(0, players.length - sold - unsold);
        return { sold, unsold, remaining };
    }, [players, currentPlayerIndex]);

    const isAlreadySold = useMemo(() => {
        if (!currentPlayer) return false;
        if (currentPlayer.status === 'SOLD') return true;
        return teams.some((t) => (t.players || []).some((p) => p.id === currentPlayer.id));
    }, [currentPlayer, teams]);

    const handleSelectTeam = (teamIndex) => {
        if (isCommitting || isAlreadySold) return;
        setSelectedTeamIndex(teamIndex);
    };

    const handleBid = (teamIndex, amount, { atBasePrice = false } = {}) => {
        if (isCommitting || isAlreadySold) return;
        const team = teams[teamIndex];
        if (!team) {
            showToast('Select a bidding team first.', 'warning');
            return;
        }

        const newBid = atBasePrice ? playerBasePrice : currentBid + amount;

        if (newBid < playerBasePrice) {
            showToast(`Bid cannot be below base price (₹${playerBasePrice}).`, 'warning');
            return;
        }

        if (newBid > team.purse) {
            showToast(`${team.name} doesn't have enough purse!`, 'warning');
            return;
        }

        setBidStack((prev) => [
            ...prev,
            {
                bidderIndex: highestBidderIndex,
                selectedTeamIndex,
                bidAmount: currentBid,
                resultingBid: newBid,
                teamName: team.name,
                delta: atBasePrice ? playerBasePrice : amount
            }
        ]);

        setCurrentBid(newBid);
        setHighestBidderIndex(teamIndex);
        setSelectedTeamIndex(teamIndex);
    };

    const handleUndoBid = () => {
        if (isCommitting || bidStack.length === 0) return;
        const newStack = [...bidStack];
        const lastBid = newStack.pop();

        setCurrentBid(lastBid.bidAmount);
        setHighestBidderIndex(lastBid.bidderIndex);
        if (lastBid.selectedTeamIndex !== undefined && lastBid.selectedTeamIndex !== null) {
            setSelectedTeamIndex(lastBid.selectedTeamIndex);
        }
        setBidStack(newStack);
    };

    const buildHistorySnapshot = () => {
        const { history: _ignored, ...snapshot } = auction;
        return [...(auction.history || []), snapshot];
    };

    const handleSold = () => {
        if (isCommittingRef.current || isAlreadySold) return;
        if (highestBidderIndex === null) {
            showToast("No bids yet! Place a bid or mark 'Unsold'.", 'warning');
            return;
        }

        const winningTeam = teams[highestBidderIndex];
        if (!winningTeam || currentBid > winningTeam.purse) {
            showToast(`${winningTeam?.name || 'Team'} does not have enough purse for ₹${currentBid}.`, 'warning');
            return;
        }

        isCommittingRef.current = true;
        setIsCommitting(true);
        setTimerRunning(false);
        setShowConfetti(true);
        confettiTimeoutRef.current = setTimeout(() => setShowConfetti(false), 2600);

        const updatedTeams = teams.map((t, idx) => (
            idx === highestBidderIndex
                ? {
                    ...t,
                    purse: t.purse - currentBid,
                    players: [...(t.players || []), { id: currentPlayer.id, name: currentPlayer.name, price: currentBid }]
                }
                : t
        ));

        const updatedPlayers = [...players];
        updatedPlayers[currentPlayerIndex] = {
            ...currentPlayer,
            status: 'SOLD',
            bid: currentBid,
            soldTo: winningTeam.name,
            soldToTeamId: winningTeam.id || null
        };

        const nextIndex = currentPlayerIndex + 1;
        const newAuction = {
            ...auction,
            teams: updatedTeams,
            players: updatedPlayers,
            currentPlayerIndex: nextIndex,
            history: buildHistorySnapshot()
        };

        soldTimeoutRef.current = setTimeout(() => {
            if (nextIndex >= players.length) {
                onFinish(newAuction);
            } else {
                onUpdate(newAuction);
            }
        }, 700);
    };

    const handleUnsold = () => {
        if (isCommittingRef.current || isAlreadySold) return;

        isCommittingRef.current = true;
        setIsCommitting(true);
        setTimerRunning(false);

        const updatedPlayers = [...players];
        updatedPlayers[currentPlayerIndex] = {
            ...currentPlayer,
            status: 'UNSOLD',
            bid: 0,
            soldTo: null
        };

        const nextIndex = currentPlayerIndex + 1;
        const newAuction = {
            ...auction,
            players: updatedPlayers,
            currentPlayerIndex: nextIndex,
            history: buildHistorySnapshot()
        };

        if (nextIndex >= players.length) {
            onFinish(newAuction);
        } else {
            onUpdate(newAuction);
        }
    };

    const handleNavigatePlayer = (targetIndex) => {
        if (isCommitting) return;
        if (targetIndex < 0 || targetIndex >= players.length) return;
        if (bidStack.length > 0 || highestBidderIndex !== null) {
            showToast('Undo active bids or mark SOLD / UNSOLD before changing player.', 'warning');
            return;
        }
        onUpdate({
            ...auction,
            currentPlayerIndex: targetIndex
        });
    };

    const getPurseStyle = (purse) => {
        const starting = Math.max(1, Number(config.startingBudget) || 1);
        const percentage = (purse / starting) * 100;
        if (percentage < 20) return { color: '#ef4444', fontWeight: 800 };
        if (percentage < 50) return { color: '#f59e0b', fontWeight: 800 };
        return { color: '#22c55e', fontWeight: 800 };
    };

    if (!currentPlayer) {
        return (
            <Card className="auction-actions-card">
                <div style={{ textAlign: 'center', padding: '1rem' }}>
                    <h3 style={{ margin: '0 0 0.5rem' }}>All Players Processed</h3>
                    <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)' }}>
                        Finish the auction to view final team squads and summaries.
                    </p>
                    <Button onClick={() => onFinish(auction)}>View Final Results</Button>
                </div>
            </Card>
        );
    }

    const heroImage = currentPlayer.profilePhotoUrl
        || currentPlayer.photoUrl
        || currentPlayer.avatarUrl
        || currentPlayer.imageUrl
        || null;

    const statusBadgeClass = isAlreadySold
        ? 'sold'
        : currentPlayerIndex > 0 && currentPlayer.status === 'UNSOLD' && currentPlayer.bid === 0 && !isAlreadySold
            ? 'live'
            : 'live';

    const statusBadgeLabel = isAlreadySold
        ? `SOLD • ₹${currentPlayer.bid}`
        : 'ON THE BLOCK';

    const progressPct = players.length > 0
        ? Math.min(100, Math.round(((currentPlayerIndex + 1) / players.length) * 100))
        : 0;

    const selectedTeam = selectedTeamIndex !== null ? teams[selectedTeamIndex] : null;
    const highestTeam = highestBidderIndex !== null ? teams[highestBidderIndex] : null;
    const lastHistory = Array.isArray(auction.history) && auction.history.length > 0
        ? auction.history[auction.history.length - 1]
        : null;
    const lastDecidedPlayer = lastHistory
        ? players[lastHistory.currentPlayerIndex] || null
        : null;
    const canUndoLastDecision = Boolean(lastHistory) && (
        currentPlayerIndex === lastHistory.currentPlayerIndex + 1 ||
        currentPlayerIndex === lastHistory.currentPlayerIndex
    );

    return (
        <div className="auction-live-wrap">
            {showConfetti && <div className="confetti-container">SOLD!</div>}

            {/* Progress & Counts Header */}
            <Card className="auction-progress-card">
                <div className="auction-progress-top">
                    <div className="auction-progress-title">
                        <span>{auction.name || 'Live Auction'}</span>
                        {auction.tournamentName && (
                            <span className="auction-mode-pill">{auction.tournamentName}</span>
                        )}
                    </div>
                    <div className="auction-progress-counts">
                        <span className="auction-stat-chip">
                            Player {currentPlayerIndex + 1}/{players.length}
                        </span>
                        <span className="auction-stat-chip sold">Sold: {auctionCounts.sold}</span>
                        <span className="auction-stat-chip unsold">Unsold: {auctionCounts.unsold}</span>
                    </div>
                </div>
                <div className="auction-progress-bar-track" aria-hidden="true">
                    <div className="auction-progress-bar-fill" style={{ width: `${progressPct}%` }} />
                </div>
            </Card>

            {/* Player Spotlight */}
            <Card className={`auction-spotlight-card ${showConfetti ? 'celebrating' : ''}`}>
                <div className="auction-spotlight-top">
                    <TeamAvatar
                        name={currentPlayer.name}
                        logoUrl={heroImage}
                        size="72px"
                        fontSize="1.65rem"
                    />
                    <div className="auction-spotlight-identity">
                        <div className="auction-spotlight-badges">
                            <span className={`auction-status-badge ${statusBadgeClass}`}>
                                {statusBadgeLabel}
                            </span>
                            <span className="auction-base-pill">
                                Base: ₹{playerBasePrice}
                            </span>
                            {(currentPlayer.isCustomPrice || currentPlayer.priceCategory) && (
                                <span className="auction-base-pill">
                                    {currentPlayer.isCustomPrice ? 'Custom Price' : currentPlayer.priceCategory}
                                </span>
                            )}
                        </div>
                        <h2 className="auction-spotlight-name">{currentPlayer.name}</h2>
                        <div className="auction-spotlight-username">
                            {currentPlayer.username
                                ? `@${currentPlayer.username}`
                                : currentPlayer.isRegistered
                                    ? 'Registered StreetScorer Player'
                                    : 'Guest / Manual Player'}
                        </div>
                    </div>
                </div>

                <div className="auction-spotlight-stats">
                    <div className="auction-spotlight-stat">
                        <div className="auction-spotlight-stat-val">{playerStats.matches}</div>
                        <div className="auction-spotlight-stat-lbl">Matches</div>
                    </div>
                    <div className="auction-spotlight-stat">
                        <div className="auction-spotlight-stat-val">{playerStats.runs}</div>
                        <div className="auction-spotlight-stat-lbl">Runs</div>
                    </div>
                    <div className="auction-spotlight-stat">
                        <div className="auction-spotlight-stat-val">{playerStats.wickets}</div>
                        <div className="auction-spotlight-stat-lbl">Wickets</div>
                    </div>
                </div>
            </Card>

            {isAlreadySold && (
                <div className="auction-already-sold-banner">
                    <span>
                        Already sold to <strong>{currentPlayer.soldTo}</strong> for <strong>₹{currentPlayer.bid}</strong>.
                    </span>
                    {canUndoLastDecision && (
                        <Button type="button" variant="secondary" onClick={onUndo} style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}>
                            Undo {lastDecidedPlayer?.name || 'Last Decision'}
                        </Button>
                    )}
                </div>
            )}

            {/* Highest Bid & Optional Timer */}
            <div className="auction-bid-timer-grid">
                <Card className="auction-bid-banner">
                    <div className="auction-bid-label">
                        {highestTeam ? 'Current Highest Bid' : 'Opening / Base Price'}
                    </div>
                    <div className="auction-bid-amount">₹{currentBid}</div>
                    <div className="auction-bid-leader">
                        {highestTeam ? (
                            <>
                                <TeamAvatar
                                    name={highestTeam.name}
                                    logoUrl={highestTeam.logoUrl}
                                    color={highestTeam.color}
                                    size="24px"
                                    fontSize="0.72rem"
                                />
                                <span>Leading: {highestTeam.name}</span>
                            </>
                        ) : (
                            <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                                No bids placed yet
                            </span>
                        )}
                    </div>
                </Card>

                <Card className="auction-timer-card">
                    <div className="auction-timer-top">
                        <span className="auction-bid-label">Bidding Timer</span>
                        <div style={{ display: 'flex', gap: '0.25rem' }}>
                            {TIMER_PRESETS.map((preset) => (
                                <button
                                    key={preset}
                                    type="button"
                                    className={`auction-mini-btn ${timerDuration === preset ? 'active' : ''}`}
                                    style={{ minHeight: '26px', padding: '0.15rem 0.45rem', fontSize: '0.7rem' }}
                                    onClick={() => {
                                        setTimerRunning(false);
                                        setTimerDuration(preset);
                                        setSecondsLeft(preset);
                                    }}
                                >
                                    {preset}s
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className={`auction-timer-value ${secondsLeft === 0 ? 'expired' : secondsLeft <= 5 ? 'warning' : ''}`}>
                        {secondsLeft === 0 ? "Time's Up" : `${secondsLeft}s`}
                    </div>

                    <div className="auction-timer-controls">
                        <button
                            type="button"
                            className="auction-mini-btn"
                            onClick={() => setTimerRunning((prev) => !prev)}
                            disabled={secondsLeft === 0 || isAlreadySold}
                        >
                            {timerRunning ? 'Pause' : 'Start'}
                        </button>
                        <button
                            type="button"
                            className="auction-mini-btn"
                            onClick={() => {
                                setTimerRunning(false);
                                setSecondsLeft(timerDuration);
                            }}
                        >
                            Reset
                        </button>
                    </div>
                </Card>
            </div>

            {/* Selected Team Increment Controls */}
            <Card className="auction-increment-card">
                <div className="auction-increment-header">
                    <span className="auction-bid-label">
                        Raise Bid {selectedTeam ? `for ${selectedTeam.name} (Purse: ₹${selectedTeam.purse})` : '— Select a team below'}
                    </span>
                    {bidStack.length > 0 && (
                        <button
                            type="button"
                            className="auction-mini-btn"
                            onClick={handleUndoBid}
                            disabled={isCommitting}
                        >
                            ↩ Undo Bid
                        </button>
                    )}
                </div>

                <div className="auction-increment-buttons">
                    {highestBidderIndex === null && playerBasePrice > 0 && (
                        <button
                            type="button"
                            className="auction-inc-btn"
                            disabled={isCommitting || isAlreadySold || !selectedTeam || selectedTeam.purse < playerBasePrice}
                            onClick={() => handleBid(selectedTeamIndex, 0, { atBasePrice: true })}
                        >
                            Base ₹{playerBasePrice}
                        </button>
                    )}
                    {INCREMENT_OPTIONS.map((inc) => (
                        <button
                            key={inc}
                            type="button"
                            className="auction-inc-btn"
                            disabled={isCommitting || isAlreadySold || !selectedTeam || selectedTeam.purse < currentBid + inc}
                            onClick={() => handleBid(selectedTeamIndex, inc)}
                        >
                            +{inc}
                        </button>
                    ))}
                </div>

                {/* Recent Bid Log */}
                <div className="auction-bid-log">
                    {bidStack.length === 0 ? (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                            No bids yet for {currentPlayer.name}.
                        </span>
                    ) : (
                        bidStack.slice(-6).map((entry, i) => (
                            <span key={i} className="auction-bid-chip">
                                {entry.teamName} → ₹{entry.resultingBid ?? (entry.delta === 0 ? currentBid : entry.bidAmount + entry.delta)}
                            </span>
                        ))
                    )}
                </div>
            </Card>

            {/* Participating Teams & Purses */}
            <div className="auction-teams-grid">
                {teams.map((team, idx) => {
                    const isSelected = selectedTeamIndex === idx;
                    const isHighest = highestBidderIndex === idx;
                    return (
                        <Card
                            key={team.id || idx}
                            className={`auction-team-card ${isSelected ? 'selected' : ''} ${isHighest ? 'highest' : ''}`}
                            onClick={() => handleSelectTeam(idx)}
                        >
                            <div className="auction-team-card-head">
                                <div className="auction-team-card-id">
                                    <TeamAvatar
                                        name={team.name}
                                        logoUrl={team.logoUrl}
                                        color={team.color}
                                        size="34px"
                                        fontSize="0.88rem"
                                    />
                                    <div style={{ minWidth: 0 }}>
                                        <h3 className="auction-team-card-name">{team.name}</h3>
                                        <div className="auction-team-card-meta">
                                            Purse: <span style={getPurseStyle(team.purse)}>₹{team.purse}</span> • {(team.players || []).length} players
                                        </div>
                                    </div>
                                </div>
                                {isHighest && <span className="auction-leading-tag">LEADING</span>}
                            </div>

                            <div className="auction-team-quick-bids" onClick={(e) => e.stopPropagation()}>
                                {[100, 500, 1000].map((inc) => (
                                    <button
                                        key={inc}
                                        type="button"
                                        className="auction-team-quick-btn"
                                        disabled={isCommitting || isAlreadySold || team.purse < currentBid + inc}
                                        onClick={() => handleBid(idx, inc)}
                                    >
                                        +{inc}
                                    </button>
                                ))}
                            </div>
                        </Card>
                    );
                })}
            </div>

            {/* Decision & Navigation Controls */}
            <Card className="auction-actions-card">
                <div className="auction-decision-row">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={handleUnsold}
                        disabled={isCommitting || isAlreadySold}
                    >
                        Unsold / Pass
                    </Button>
                    <Button
                        type="button"
                        onClick={handleSold}
                        disabled={isCommitting || isAlreadySold || highestBidderIndex === null}
                        style={{ backgroundColor: '#22c55e', color: '#ffffff' }}
                    >
                        {isCommitting ? 'Saving...' : 'SOLD!'}
                    </Button>
                </div>

                <div className="auction-nav-row">
                    <button
                        type="button"
                        className="auction-mini-btn"
                        disabled={isCommitting || currentPlayerIndex <= 0}
                        onClick={() => handleNavigatePlayer(currentPlayerIndex - 1)}
                    >
                        ← Prev Player
                    </button>

                    {auction.history && auction.history.length > 0 && (
                        <button
                            type="button"
                            className="auction-mini-btn"
                            disabled={isCommitting || !canUndoLastDecision}
                            title={!canUndoLastDecision ? 'Navigate back to the latest decided player to undo.' : undefined}
                            onClick={onUndo}
                        >
                            ↩ Undo {lastDecidedPlayer?.name || 'Last Decision'}
                        </button>
                    )}

                    <button
                        type="button"
                        className="auction-mini-btn"
                        disabled={isCommitting || currentPlayerIndex >= players.length - 1}
                        onClick={() => handleNavigatePlayer(currentPlayerIndex + 1)}
                    >
                        Next Player →
                    </button>
                </div>
            </Card>

            <style>{`
                .confetti-container {
                    position: fixed;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    font-size: 2.5rem;
                    font-weight: 900;
                    color: #22c55e;
                    text-shadow: 0 4px 20px rgba(0,0,0,0.45);
                    z-index: 1000;
                    animation: popUp 0.45s cubic-bezier(0.175, 0.885, 0.32, 1.275);
                    pointer-events: none;
                }
                @keyframes popUp {
                    0% { transform: translate(-50%, -50%) scale(0); opacity: 0; }
                    100% { transform: translate(-50%, -50%) scale(1.15); opacity: 1; }
                }
            `}</style>
        </div>
    );
};
