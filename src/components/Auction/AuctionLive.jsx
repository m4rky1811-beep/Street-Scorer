import React, { useState } from 'react';
import { Button, Card } from '../Common';
import { useToast } from '../Feedback';

const defaultBatting = { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0, highestScore: 0 };
const defaultBowling = { innings: 0, ballsBowled: 0, wickets: 0 };

export const AuctionLive = ({ auction, onUpdate, onUndo, onFinish }) => {
    const { teams, players, currentPlayerIndex, config } = auction;
    const currentPlayer = players[currentPlayerIndex];

    const [currentBid, setCurrentBid] = useState(config.basePrice || 0);
    const [highestBidderIndex, setHighestBidderIndex] = useState(null);
    const [bidStack, setBidStack] = useState([]); // Array of { bidderIndex, bidAmount }
    const [showConfetti, setShowConfetti] = useState(false);
    const { showToast } = useToast();

    const handleBid = (teamIndex, amount) => {
        const team = teams[teamIndex];
        const newBid = currentBid + amount;

        if (newBid > team.purse) {
            showToast(`${team.name} doesn't have enough purse!`, 'warning');
            return;
        }

        // Save current state to stack before updating
        setBidStack([...bidStack, { bidderIndex: highestBidderIndex, bidAmount: currentBid }]);

        setCurrentBid(newBid);
        setHighestBidderIndex(teamIndex);
    };

    const handleUndoBid = () => {
        if (bidStack.length === 0) return;

        const newStack = [...bidStack];
        const lastBid = newStack.pop();

        setCurrentBid(lastBid.bidAmount);
        setHighestBidderIndex(lastBid.bidderIndex);
        setBidStack(newStack);
    };

    const handleSold = () => {
        if (highestBidderIndex === null) {
            showToast("No bids yet! Use 'Unsold' if no one wants to buy.", 'warning');
            return;
        }

        // Trigger confetti
        setShowConfetti(true);
        setTimeout(() => setShowConfetti(false), 3000);

        const updatedTeams = [...teams];
        const winner = updatedTeams[highestBidderIndex];

        winner.purse -= currentBid;
        winner.players = [...(winner.players || []), { id: currentPlayer.id, price: currentBid }];

        const updatedPlayers = [...players];
        updatedPlayers[currentPlayerIndex] = {
            ...currentPlayer,
            status: 'SOLD',
            bid: currentBid,
            soldTo: winner.name
        };

        const nextIndex = currentPlayerIndex + 1;

        // Save current state to history for Undo Player
        const currentHistory = [...(auction.history || [])];
        currentHistory.push({ ...auction });

        const newAuction = {
            ...auction,
            teams: updatedTeams,
            players: updatedPlayers,
            currentPlayerIndex: nextIndex,
            history: currentHistory
        };

        // Short delay to show confetti and the "SOLD" state
        setTimeout(() => {
            if (nextIndex >= players.length) {
                onFinish();
            } else {
                setCurrentBid(config.basePrice || 0);
                setHighestBidderIndex(null);
                setBidStack([]);
                onUpdate(newAuction);
            }
        }, 800);
    };

    const handleUnsold = () => {
        const updatedPlayers = [...players];
        updatedPlayers[currentPlayerIndex] = {
            ...currentPlayer,
            status: 'UNSOLD'
        };

        const nextIndex = currentPlayerIndex + 1;

        // Save to history
        const currentHistory = [...(auction.history || [])];
        currentHistory.push({ ...auction });

        const newAuction = {
            ...auction,
            players: updatedPlayers,
            currentPlayerIndex: nextIndex,
            history: currentHistory
        };

        if (nextIndex >= players.length) {
            onFinish();
        } else {
            setCurrentBid(config.basePrice || 0);
            setHighestBidderIndex(null);
            setBidStack([]);
            onUpdate(newAuction);
        }
    };

    const getPurseStyle = (purse) => {
        const percentage = (purse / config.startingBudget) * 100;
        if (percentage < 20) return { color: 'var(--error)', fontWeight: 'bold' };
        if (percentage < 50) return { color: '#f59e0b', fontWeight: 'bold' }; // Amber
        return { color: 'var(--success)', fontWeight: 'bold' };
    };

    if (!currentPlayer) return <div>No more players!</div>;

    const formatStat = (value, length = 3) => String(Math.max(0, Math.floor(value) || 0)).padStart(length, '0');
    const batting = currentPlayer.stats?.batting || defaultBatting;
    const bowling = currentPlayer.stats?.bowling || defaultBowling;
    const dismissals = Math.max(batting.innings - batting.notOuts, 0);
    const average = dismissals > 0 ? (batting.runs / dismissals).toFixed(2) : batting.runs > 0 ? batting.runs.toFixed(2) : '0.00';
    const strikeRate = batting.balls > 0 ? ((batting.runs / batting.balls) * 100).toFixed(1) : '0.0';
    const matchesPlayed = Math.max(batting.innings, bowling.innings);
    const highestScore = batting.highestScore || 0;
    const averageDisplay = average.padStart(5, '0');
    const strikeRateDisplay = strikeRate.padStart(5, '0');
    const profileTeam = currentPlayer.teamName || currentPlayer.team || 'Auction Pool';
    const heroInitial = currentPlayer.name?.charAt(0).toUpperCase() || 'P';
    const heroImage = currentPlayer.profilePhotoUrl || currentPlayer.photoUrl || currentPlayer.avatarUrl || currentPlayer.imageUrl || null;
    const bottomLeft = `${String(batting.balls || 0).padStart(3, '0')}/${String(batting.runs || 0).padStart(3, '0')}`;
    const bottomRight = `${String(batting.fours || 0).padStart(2, '0')}/${String(batting.sixes || 0).padStart(2, '0')}`;
    const bidStatusText = highestBidderIndex !== null
        ? `Current Bid: ₹${currentBid}${teams[highestBidderIndex] ? ` (by ${teams[highestBidderIndex].name})` : ''}`
        : `Base Price: ₹${config.basePrice || 0}`;
    const statRows = [
        { label: 'Matches', value: formatStat(matchesPlayed) },
        { label: 'Runs', value: formatStat(batting.runs) },
        { label: 'Highest Score', value: formatStat(highestScore) },
        { label: 'Average', value: averageDisplay },
        { label: 'Strike Rate', value: strikeRateDisplay }
    ];

    return (
        <div className="auction-live">
            {showConfetti && <div className="confetti-container">🎉 SOLD! 🎉</div>}

            <div className="current-player-section" style={{ textAlign: 'center', marginBottom: '1.5rem', position: 'relative' }}>
                <div className="auction-profile-card" style={{ transform: showConfetti ? 'scale(1.01)' : 'scale(1)' }}>
                    <div className="auction-profile-left">
                        <div className="auction-profile-photo">
                            {heroImage ? (
                                <img src={heroImage} alt={currentPlayer.name} />
                            ) : (
                                <span>{heroInitial}</span>
                            )}
                        </div>
                        <h2>{currentPlayer.name}</h2>
                        <p className="auction-profile-team">{profileTeam}</p>
                    </div>
                    <div className="auction-profile-right">
                        <div className="auction-profile-stats-title">PROFILE PLAYER</div>
                        <div className="auction-profile-bid-status">{bidStatusText}</div>
                        <div className="auction-profile-stats-grid">
                            {statRows.map(stat => (
                                <div key={stat.label} className="auction-profile-stat-row">
                                    <span>{stat.label}</span>
                                    <strong>{stat.value}</strong>
                                </div>
                            ))}
                        </div>
                        <div className="auction-profile-extra-row">
                            <span>{bottomLeft}</span>
                            <span>{bottomRight}</span>
                        </div>
                    </div>
                </div>

                {bidStack.length > 0 && (
                    <button
                        onClick={handleUndoBid}
                        style={{
                            position: 'absolute',
                            right: '10px',
                            bottom: '-15px',
                            background: 'var(--surface-light)',
                            border: '1px solid var(--glass-border)',
                            borderRadius: '50px',
                            padding: '4px 12px',
                            fontSize: '0.7rem',
                            cursor: 'pointer',
                            zIndex: 10
                        }}
                    >
                        ↩ Undo Bid
                    </button>
                )}
            </div>

            <div className="bid-log" style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Recent Bids</div>
                <div style={{ display: 'flex', gap: '0.5rem', overflowX: 'auto', paddingBottom: '5px' }}>
                    {bidStack.length === 0 ? (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>No bidding history yet...</span>
                    ) : (
                        bidStack.slice(-5).map((bid, i) => (
                            <span key={i} style={{
                                background: 'var(--surface-light)',
                                padding: '4px 10px',
                                borderRadius: '4px',
                                fontSize: '0.8rem',
                                border: '1px solid var(--glass-border)',
                                whiteSpace: 'nowrap'
                            }}>
                                {bid.bidderIndex !== null ? teams[bid.bidderIndex].name : 'Base'} → ₹{bid.bidAmount}
                            </span>
                        ))
                    )}
                </div>
            </div>

            <div className="bidding-controls" style={{ display: 'grid', gap: '1rem', marginBottom: '2rem' }}>
                {teams.map((team, idx) => (
                    <Card key={idx} style={{
                        border: highestBidderIndex === idx ? '2px solid var(--primary)' : '1px solid var(--glass-border)',
                        boxShadow: highestBidderIndex === idx ? '0 0 15px rgba(var(--primary-rgb), 0.3)' : 'none',
                        transition: 'all 0.2s ease'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                            <div>
                                <h3 style={{ margin: 0 }}>{team.name}</h3>
                                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                    Purse: <span style={getPurseStyle(team.purse)}>₹{team.purse}</span>
                                </p>
                            </div>
                            {highestBidderIndex === idx && <span className="badge" style={{ background: 'var(--primary)', color: 'white', padding: '2px 8px', borderRadius: '4px', fontSize: '0.7rem' }}>HIGHEST BID</span>}
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button
                                className="bid-btn"
                                onClick={() => handleBid(idx, 100)}
                                disabled={team.purse < currentBid + 100}
                                style={{ opacity: team.purse < currentBid + 100 ? 0.3 : 1 }}
                            >+100</button>
                            <button
                                className="bid-btn"
                                onClick={() => handleBid(idx, 500)}
                                disabled={team.purse < currentBid + 500}
                                style={{ opacity: team.purse < currentBid + 500 ? 0.3 : 1 }}
                            >+500</button>
                            <button
                                className="bid-btn"
                                onClick={() => handleBid(idx, 1000)}
                                disabled={team.purse < currentBid + 1000}
                                style={{ opacity: team.purse < currentBid + 1000 ? 0.3 : 1 }}
                            >+1000</button>
                        </div>
                    </Card>
                ))}
            </div>

            <div style={{ display: 'flex', gap: '1rem', flexDirection: 'column' }}>
                <div style={{ display: 'flex', gap: '1rem' }}>
                    <Button variant="secondary" onClick={handleUnsold} style={{ flex: 1 }}>Unsold / Pass</Button>
                    <Button onClick={handleSold} style={{ flex: 2, backgroundColor: 'var(--success)', color: '#FFFFFF' }} disabled={highestBidderIndex === null}>
                        SOLD !
                    </Button>
                </div>

                {auction.history && auction.history.length > 0 && (
                    <button
                        onClick={onUndo}
                        style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-secondary)',
                            fontSize: '0.8rem',
                            textDecoration: 'underline',
                            cursor: 'pointer'
                        }}
                    >
                        ← Previous Player (Mistake?)
                    </button>
                )}
            </div>

            <style>{`
                .bid-btn {
                    flex: 1;
                    padding: 8px;
                    border-radius: 6px;
                    border: 1px solid var(--primary);
                    background: transparent;
                    color: var(--primary);
                    font-weight: bold;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .bid-btn:hover:not(:disabled) {
                    background: var(--primary);
                    color: white;
                }
                .bid-btn:active:not(:disabled) {
                    transform: scale(0.95);
                }
                .confetti-container {
                    position: fixed;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    font-size: 3rem;
                    font-weight: bold;
                    color: gold;
                    text-shadow: 0 0 20px rgba(0,0,0,0.5);
                    z-index: 1000;
                    animation: popUp 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275);
                    pointer-events: none;
                }
                @keyframes popUp {
                    0% { transform: translate(-50%, -50%) scale(0); opacity: 0; }
                    100% { transform: translate(-50%, -50%) scale(1.2); opacity: 1; }
                }
            `}</style>
        </div>
    );
};
