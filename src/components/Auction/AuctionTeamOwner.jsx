import React, { useEffect, useMemo, useState } from 'react';
import { auth } from '../../firebase';
import { matchesDB } from '../../utils/db';
import { fetchPublicMatches } from '../../utils/syncService';
import { computeCareerStatsFromMatches } from '../../utils/playerStats';
import {
    claimAuctionTeam,
    computeSecondsLeft,
    createInitialLiveState,
    placeTeamOwnerBid,
    updateTeamSquadManagement
} from '../../utils/auctionRoomService';
import { Button, Card, Input, TeamAvatar } from '../Common';
import { useToast } from '../Feedback';
import { AuctionTeamDetailModal } from './AuctionTeamDetailModal';
import './AuctionTeamOwner.css';

const INCREMENT_OPTIONS = [100, 250, 500, 1000];
const SQUAD_ROLE_OPTIONS = [
    { value: '', label: 'Unassigned' },
    { value: 'C', label: 'Captain (C)' },
    { value: 'VC', label: 'Vice-Captain (VC)' },
    { value: 'WK', label: 'Wicketkeeper (WK)' },
    { value: 'XI', label: 'Playing XI' },
    { value: 'RES', label: 'Reserve' }
];

const getSavedTeamId = (auctionId) => {
    try {
        return localStorage.getItem(`streetscorer_auction_owner_${auctionId}`) || '';
    } catch {
        return '';
    }
};

const setSavedTeamId = (auctionId, teamId) => {
    try {
        if (teamId) {
            localStorage.setItem(`streetscorer_auction_owner_${auctionId}`, teamId);
        } else {
            localStorage.removeItem(`streetscorer_auction_owner_${auctionId}`);
        }
    } catch {
        // Ignore storage errors
    }
};

export const AuctionTeamOwner = ({ auction, onAuctionUpdated, onRequireSignIn = null, onBack }) => {
    const { teams = [], players = [], currentPlayerIndex = 0, config = {} } = auction;
    const { showToast } = useToast();
    const isSignedIn = Boolean(auth.currentUser?.uid);

    const [myTeamId, setMyTeamId] = useState(() => getSavedTeamId(auction.id));
    const [pendingTeamId, setPendingTeamId] = useState(null);
    const [pinInput, setPinInput] = useState('');
    const [ownerNameInput, setOwnerNameInput] = useState(
        () => auth.currentUser?.displayName || ''
    );
    const [claimError, setClaimError] = useState('');
    const [claiming, setClaiming] = useState(false);

    const [activeTab, setActiveTab] = useState(() => (auction.status === 'RESULTS' ? 'squad' : 'bid'));
    const [isBidding, setIsBidding] = useState(false);
    const [allMatches, setAllMatches] = useState([]);
    const [openedTeamId, setOpenedTeamId] = useState(null);

    const myTeam = useMemo(
        () => teams.find((t) => t.id === myTeamId) || null,
        [teams, myTeamId]
    );

    const [editedRoles, setEditedRoles] = useState(null);
    const [editedNotes, setEditedNotes] = useState(null);
    const [savingSquad, setSavingSquad] = useState(false);

    const squadRolesDraft = editedRoles ?? (myTeam?.squadRoles || {});
    const squadNotesDraft = editedNotes ?? (myTeam?.squadNotes || '');
    const effectiveTab = auction.status === 'RESULTS' && activeTab === 'bid' ? 'squad' : activeTab;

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
                if (active) setAllMatches(Array.from(byId.values()));
            } catch {
                if (active) setAllMatches([]);
            }
        };
        loadMatches();
        return () => { active = false; };
    }, []);

    const liveState = useMemo(() => createInitialLiveState(auction), [auction]);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const secondsLeft = computeSecondsLeft(liveState, nowMs);

    useEffect(() => {
        if (!liveState.timerRunning || !liveState.timerEndsAt) return undefined;
        const interval = setInterval(() => {
            setNowMs(Date.now());
        }, 500);
        return () => clearInterval(interval);
    }, [liveState]);

    const currentPlayer = players[currentPlayerIndex] || null;
    const playerBasePrice = Number(currentPlayer?.basePrice ?? config.basePrice ?? 0) || 0;

    const currentPlayerStats = useMemo(() => {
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
        const bat = currentPlayer.stats?.batting;
        const bowl = currentPlayer.stats?.bowling;
        return {
            matches: currentPlayer.stats?.matches ?? Math.max(bat?.innings || 0, bowl?.innings || 0),
            runs: bat?.runs || 0,
            wickets: bowl?.wickets || 0
        };
    }, [allMatches, currentPlayer]);

    const handleSelectTeamToClaim = async (team) => {
        if (!isSignedIn) {
            setClaimError('Sign in is required to claim a team and place live bids.');
            onRequireSignIn?.();
            return;
        }
        const requiresPin = Boolean(team.hasOwnerPin || team.ownerPin);
        if (requiresPin && pendingTeamId !== team.id) {
            setPendingTeamId(team.id);
            setPinInput('');
            setClaimError('');
            return;
        }
        setClaiming(true);
        setClaimError('');
        try {
            const updated = await claimAuctionTeam({
                auctionId: auction.id,
                teamId: team.id,
                pin: requiresPin ? pinInput : '',
                ownerUid: auth.currentUser?.uid || null,
                ownerName: ownerNameInput || 'Team Owner'
            });
            setSavedTeamId(auction.id, team.id);
            setMyTeamId(team.id);
            setPendingTeamId(null);
            setPinInput('');
            onAuctionUpdated?.(updated);
            showToast(`Joined as ${team.name} owner!`, 'success');
        } catch (err) {
            setClaimError(err?.message || 'Unable to claim team.');
        } finally {
            setClaiming(false);
        }
    };

    const handlePlaceBid = async (amount, { atBasePrice = false } = {}) => {
        if (!myTeam || isBidding) return;
        setIsBidding(true);
        try {
            const updated = await placeTeamOwnerBid({
                auctionId: auction.id,
                teamId: myTeam.id,
                amount,
                atBasePrice,
                ownerName: ownerNameInput || myTeam.claimedByName || 'Team Owner'
            });
            onAuctionUpdated?.(updated);
        } catch (err) {
            showToast(err?.message || 'Could not place bid.', 'warning');
        } finally {
            setIsBidding(false);
        }
    };

    const handleRoleChange = (playerId, roleValue) => {
        setEditedRoles({
            ...squadRolesDraft,
            [playerId]: roleValue
        });
    };

    const handleSaveSquadManagement = async () => {
        if (!myTeam) return;
        setSavingSquad(true);
        try {
            const updated = await updateTeamSquadManagement({
                auctionId: auction.id,
                teamId: myTeam.id,
                squadRoles: squadRolesDraft,
                squadNotes: squadNotesDraft
            });
            setEditedRoles(null);
            setEditedNotes(null);
            onAuctionUpdated?.(updated);
            showToast('Squad roles and notes saved!', 'success');
        } catch (err) {
            showToast(err?.message || 'Could not save squad changes.', 'error');
        } finally {
            setSavingSquad(false);
        }
    };

    // Team Selection Gate
    if (!myTeam) {
        return (
            <div className="auction-owner-wrap">
                <Card className="auction-owner-gate-card">
                    <div className="auction-owner-gate-head">
                        <span className="auction-role-tag owner">TEAM OWNER</span>
                        {auction.roomCode && (
                            <span className="auction-stat-chip">Room: {auction.roomCode}</span>
                        )}
                    </div>
                    <h3 className="auction-owner-gate-title">
                        Select Your Franchise — {auction.name || 'Player Auction'}
                    </h3>
                    <p className="auction-owner-gate-sub">
                        Claim your team to view your available purse, place live bids, inspect competing bids, and manage your purchased squad.
                    </p>

                    <div style={{ marginBottom: '0.85rem' }}>
                        <Input
                            label="Your Name (Shown on Bids)"
                            placeholder="e.g. Team Owner"
                            value={ownerNameInput}
                            onChange={(e) => setOwnerNameInput(e.target.value)}
                        />
                    </div>

                    {!isSignedIn && (
                        <div className="auction-hub-error" style={{ marginBottom: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                            <span>Sign in required to claim a team, place live bids, and sync squad updates.</span>
                            {onRequireSignIn && (
                                <Button type="button" onClick={onRequireSignIn} style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem' }}>
                                    Sign In
                                </Button>
                            )}
                        </div>
                    )}

                    {claimError && <div className="auction-hub-error" style={{ marginBottom: '0.75rem' }}>{claimError}</div>}

                    <div className="auction-owner-team-picker">
                        {teams.map((team) => {
                            const isPinPromptOpen = pendingTeamId === team.id;
                            const requiresPin = Boolean(team.hasOwnerPin || team.ownerPin);
                            return (
                                <div key={team.id} className="auction-owner-pick-card">
                                    <div className="auction-owner-pick-row">
                                        <div className="auction-team-card-id">
                                            <TeamAvatar
                                                name={team.name}
                                                logoUrl={team.logoUrl}
                                                color={team.color}
                                                size="40px"
                                                fontSize="0.95rem"
                                            />
                                            <div>
                                                <div className="auction-team-card-name">{team.name}</div>
                                                <div className="auction-team-card-meta">
                                                    Purse: <strong>₹{team.purse}</strong> • {(team.players || []).length} players
                                                    {requiresPin ? ' • PIN Protected' : ''}
                                                </div>
                                            </div>
                                        </div>

                                        {!isPinPromptOpen && (
                                            <Button
                                                type="button"
                                                disabled={claiming || !isSignedIn}
                                                onClick={() => handleSelectTeamToClaim(team)}
                                            >
                                                {requiresPin ? 'Enter PIN' : 'Select Team'}
                                            </Button>
                                        )}
                                    </div>

                                    {isPinPromptOpen && (
                                        <div className="auction-owner-pin-row">
                                            <Input
                                                label="Team PIN"
                                                placeholder="Enter team passcode"
                                                value={pinInput}
                                                onChange={(e) => setPinInput(e.target.value)}
                                            />
                                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}>
                                                <Button
                                                    type="button"
                                                    disabled={claiming}
                                                    onClick={() => handleSelectTeamToClaim(team)}
                                                >
                                                    {claiming ? 'Joining...' : 'Verify & Join'}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    onClick={() => {
                                                        setPendingTeamId(null);
                                                        setClaimError('');
                                                    }}
                                                >
                                                    Cancel
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {onBack && (
                        <div style={{ marginTop: '1rem' }}>
                            <Button type="button" variant="secondary" onClick={onBack}>
                                ← Back to Roles
                            </Button>
                        </div>
                    )}
                </Card>
            </div>
        );
    }

    const myBoughtPlayers = myTeam.players || [];
    const totalSpent = myBoughtPlayers.reduce((sum, p) => sum + (Number(p?.price) || 0), 0);
    const startingPurse = Number(config.startingBudget) || (Number(myTeam.purse) + totalSpent) || 1;
    const pursePct = Math.max(0, Math.min(100, Math.round((Number(myTeam.purse) / startingPurse) * 100)));

    const isAlreadySold = Boolean(
        currentPlayer &&
        (currentPlayer.status === 'SOLD' || teams.some((t) => (t.players || []).some((p) => p.id === currentPlayer.id)))
    );
    const highestTeam = liveState.highestBidderIndex !== null ? teams[liveState.highestBidderIndex] : null;
    const isMyTeamLeading = highestTeam?.id === myTeam.id;
    const bidStack = liveState.bidStack || [];
    const biddingOpen = Boolean(liveState.biddingOpen);
    const isOpeningBid = liveState.highestBidderIndex === null;

    let bidBlockedReason = '';
    if (auction.status !== 'LIVE') bidBlockedReason = 'Auction has finished.';
    else if (!currentPlayer) bidBlockedReason = 'Waiting for next player.';
    else if (isAlreadySold) bidBlockedReason = `${currentPlayer.name} is already sold.`;
    else if (!biddingOpen) bidBlockedReason = 'Waiting for Organizer to start bidding.';
    else if (isMyTeamLeading) bidBlockedReason = `${myTeam.name} currently holds the highest bid.`;

    return (
        <div className="auction-owner-wrap">
            {/* Team Owner Purse & Identity Summary */}
            <Card className="auction-owner-purse-card">
                <div className="auction-owner-purse-top">
                    <div className="auction-team-card-id">
                        <TeamAvatar
                            name={myTeam.name}
                            logoUrl={myTeam.logoUrl}
                            color={myTeam.color}
                            size="46px"
                            fontSize="1.05rem"
                        />
                        <div>
                            <div className="auction-owner-name-row">
                                <h3 className="auction-owner-team-name">{myTeam.name}</h3>
                                <span className="auction-role-tag owner">TEAM OWNER</span>
                            </div>
                            <div className="auction-team-card-meta">
                                {auction.name || 'Player Auction'}
                                {auction.roomCode ? ` • Room ${auction.roomCode}` : ''}
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="auction-mini-btn"
                        onClick={() => {
                            setSavedTeamId(auction.id, '');
                            setMyTeamId('');
                            setEditedRoles(null);
                            setEditedNotes(null);
                        }}
                    >
                        Switch Team
                    </button>
                </div>

                <div className="auction-owner-metrics">
                    <div className="auction-owner-metric">
                        <span className="auction-owner-metric-lbl">Available Purse</span>
                        <strong className="auction-owner-metric-val purse">₹{myTeam.purse}</strong>
                    </div>
                    <div className="auction-owner-metric">
                        <span className="auction-owner-metric-lbl">Total Spent</span>
                        <strong className="auction-owner-metric-val">₹{totalSpent}</strong>
                    </div>
                    <div className="auction-owner-metric">
                        <span className="auction-owner-metric-lbl">Squad Size</span>
                        <strong className="auction-owner-metric-val">{myBoughtPlayers.length} Players</strong>
                    </div>
                </div>

                <div className="auction-progress-bar-track" aria-hidden="true">
                    <div className="auction-progress-bar-fill" style={{ width: `${pursePct}%` }} />
                </div>
            </Card>

            {/* Sub-Navigation Tabs */}
            <div className="auction-subtabs">
                {auction.status === 'LIVE' && (
                    <button
                        type="button"
                        className={`auction-subtab ${effectiveTab === 'bid' ? 'active' : ''}`}
                        onClick={() => setActiveTab('bid')}
                    >
                        Live Bid
                    </button>
                )}
                <button
                    type="button"
                    className={`auction-subtab ${effectiveTab === 'inspect' ? 'active' : ''}`}
                    onClick={() => setActiveTab('inspect')}
                >
                    Inspect Bids & Teams ({teams.length})
                </button>
                <button
                    type="button"
                    className={`auction-subtab ${effectiveTab === 'squad' ? 'active' : ''}`}
                    onClick={() => setActiveTab('squad')}
                >
                    My Squad ({myBoughtPlayers.length})
                </button>
            </div>

            {/* TAB 1: LIVE BID */}
            {effectiveTab === 'bid' && auction.status === 'LIVE' && (
                <>
                    {currentPlayer ? (
                        <Card className="auction-spotlight-card">
                            <div className="auction-spotlight-top">
                                <TeamAvatar
                                    name={currentPlayer.name}
                                    logoUrl={currentPlayer.profilePhotoUrl || currentPlayer.photoUrl || null}
                                    size="68px"
                                    fontSize="1.55rem"
                                />
                                <div className="auction-spotlight-identity">
                                    <div className="auction-spotlight-badges">
                                        <span className={`auction-status-badge ${isAlreadySold ? 'sold' : 'live'}`}>
                                            {isAlreadySold
                                                ? `SOLD • ₹${currentPlayer.bid}`
                                                : biddingOpen
                                                    ? 'BIDDING OPEN'
                                                    : 'WAITING FOR ORGANIZER'}
                                        </span>
                                        <span className="auction-base-pill">Base: ₹{playerBasePrice}</span>
                                        <span className="auction-stat-chip">
                                            Player {currentPlayerIndex + 1}/{players.length}
                                        </span>
                                    </div>
                                    <h2 className="auction-spotlight-name">{currentPlayer.name}</h2>
                                    <div className="auction-spotlight-username">
                                        {currentPlayer.username
                                            ? `@${currentPlayer.username}`
                                            : currentPlayer.isRegistered
                                                ? 'Registered Player'
                                                : 'Guest Player'}
                                    </div>
                                </div>
                            </div>

                            <div className="auction-spotlight-stats">
                                <div className="auction-spotlight-stat">
                                    <div className="auction-spotlight-stat-val">{currentPlayerStats.matches}</div>
                                    <div className="auction-spotlight-stat-lbl">Matches</div>
                                </div>
                                <div className="auction-spotlight-stat">
                                    <div className="auction-spotlight-stat-val">{currentPlayerStats.runs}</div>
                                    <div className="auction-spotlight-stat-lbl">Runs</div>
                                </div>
                                <div className="auction-spotlight-stat">
                                    <div className="auction-spotlight-stat-val">{currentPlayerStats.wickets}</div>
                                    <div className="auction-spotlight-stat-lbl">Wickets</div>
                                </div>
                            </div>
                        </Card>
                    ) : (
                        <Card className="auction-actions-card">
                            <div style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
                                Waiting for Organizer to finish or advance the auction.
                            </div>
                        </Card>
                    )}

                    {/* Current Highest Bid + Synchronized Countdown */}
                    <div className="auction-bid-timer-grid">
                        <Card className={`auction-bid-banner ${isMyTeamLeading ? 'owner-leading' : ''}`}>
                            <div className="auction-bid-label">
                                {highestTeam ? 'Current Highest Bid' : 'Opening / Base Price'}
                            </div>
                            <div className="auction-bid-amount">₹{liveState.currentBid}</div>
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
                                        <span>
                                            {isMyTeamLeading
                                                ? `Your Team (${highestTeam.name}) is Leading!`
                                                : `Leading: ${highestTeam.name}`}
                                        </span>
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
                                <span className="auction-bid-label">Countdown</span>
                                <span className="auction-stat-chip">
                                    {liveState.timerRunning ? 'LIVE' : 'PAUSED'}
                                </span>
                            </div>
                            <div className={`auction-timer-value ${secondsLeft === 0 ? 'expired' : secondsLeft <= 5 ? 'warning' : ''}`}>
                                {secondsLeft === 0 ? "Time's Up" : `${secondsLeft}s`}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                Controlled by Organizer
                            </div>
                        </Card>
                    </div>

                    {/* Team Owner Bid Controls */}
                    <Card className="auction-increment-card">
                        <div className="auction-increment-header">
                            <span className="auction-bid-label">
                                Place Bid as {myTeam.name} (Available: ₹{myTeam.purse})
                            </span>
                        </div>

                        {bidBlockedReason && (
                            <div className={`auction-owner-notice ${isMyTeamLeading ? 'leading' : ''}`}>
                                {bidBlockedReason}
                            </div>
                        )}

                        <div className="auction-increment-buttons">
                            {isOpeningBid && (
                                <button
                                    type="button"
                                    className="auction-inc-btn"
                                    disabled={Boolean(bidBlockedReason) || isBidding || Number(myTeam.purse) < playerBasePrice}
                                    onClick={() => handlePlaceBid(0, { atBasePrice: true })}
                                >
                                    Bid Base ₹{playerBasePrice}
                                </button>
                            )}
                            {INCREMENT_OPTIONS.map((inc) => (
                                <button
                                    key={inc}
                                    type="button"
                                    className="auction-inc-btn"
                                    disabled={
                                        Boolean(bidBlockedReason) ||
                                        isBidding ||
                                        Number(myTeam.purse) < Number(liveState.currentBid) + inc
                                    }
                                    onClick={() => handlePlaceBid(inc)}
                                >
                                    +₹{inc} (₹{Number(liveState.currentBid) + inc})
                                </button>
                            ))}
                        </div>

                        {/* Live Bid Feed */}
                        <div className="auction-owner-feed-head">Live Bid Feed</div>
                        {bidStack.length === 0 ? (
                            <div className="auction-rooms-empty">
                                No bids placed on {currentPlayer?.name || 'this player'} yet.
                            </div>
                        ) : (
                            <div className="auction-bid-feed-list">
                                {[...bidStack].reverse().map((entry, i) => {
                                    const isMine = entry.teamId === myTeam.id;
                                    return (
                                        <div key={entry.id || i} className={`auction-bid-feed-row ${isMine ? 'mine' : ''}`}>
                                            <div className="auction-bid-feed-left">
                                                <strong>{entry.teamName}</strong>
                                                {isMine && <span className="auction-you-pill">YOU</span>}
                                                {entry.delta > 0 && (
                                                    <span className="auction-bid-delta">+₹{entry.delta}</span>
                                                )}
                                            </div>
                                            <div className="auction-bid-feed-amount">
                                                ₹{entry.resultingBid}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </Card>
                </>
            )}

            {/* TAB 2: INSPECT OTHER BIDS & TEAMS */}
            {effectiveTab === 'inspect' && (
                <div className="auction-owner-inspect-stack">
                    <Card className="auction-increment-card">
                        <div className="auction-section-header" style={{ marginBottom: '0.5rem' }}>
                            <h3 className="auction-section-title">Current Player Bid History</h3>
                            <span className="auction-stat-chip">{bidStack.length} Bids</span>
                        </div>
                        {bidStack.length === 0 ? (
                            <div className="auction-rooms-empty">No bids placed on the current player yet.</div>
                        ) : (
                            <div className="auction-bid-feed-list">
                                {[...bidStack].reverse().map((entry, i) => (
                                    <div key={entry.id || i} className={`auction-bid-feed-row ${entry.teamId === myTeam.id ? 'mine' : ''}`}>
                                        <div className="auction-bid-feed-left">
                                            <strong>{entry.teamName}</strong>
                                            {entry.teamId === myTeam.id && <span className="auction-you-pill">YOU</span>}
                                            <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                                                {entry.ownerName || 'Bid'}
                                            </span>
                                        </div>
                                        <div className="auction-bid-feed-amount">₹{entry.resultingBid}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>

                    <div className="auction-owner-teams-list">
                        {teams.map((team) => {
                            const bought = team.players || [];
                            const spent = bought.reduce((s, p) => s + (Number(p?.price) || 0), 0);
                            const isMine = team.id === myTeam.id;
                            const isLeading = highestTeam?.id === team.id;
                            return (
                                <Card
                                    key={team.id}
                                    className={`auction-owner-inspect-team ${isMine ? 'mine' : ''}`}
                                    style={{ cursor: 'pointer' }}
                                    onClick={() => setOpenedTeamId(team.id)}
                                >
                                    <div className="auction-team-card-head">
                                        <div className="auction-team-card-id">
                                            <TeamAvatar
                                                name={team.name}
                                                logoUrl={team.logoUrl}
                                                color={team.color}
                                                size="36px"
                                                fontSize="0.9rem"
                                            />
                                            <div>
                                                <div className="auction-owner-name-row">
                                                    <h4 className="auction-team-card-name">{team.name}</h4>
                                                    {isMine && <span className="auction-you-pill">YOUR TEAM</span>}
                                                    {isLeading && <span className="auction-leading-tag">LEADING</span>}
                                                </div>
                                                <div className="auction-team-card-meta">
                                                    Purse: <strong>₹{team.purse}</strong> • Spent: ₹{spent} • {bought.length} players
                                                </div>
                                            </div>
                                        </div>
                                        <span className="auction-open-team-hint">View ›</span>
                                    </div>

                                    {bought.length > 0 ? (
                                        <div className="auction-mini-squad-list">
                                            {bought.map((p) => (
                                                <div key={p.id} className="auction-mini-squad-row">
                                                    <span>
                                                        {p.name}
                                                        {team.squadRoles?.[p.id] ? ` (${team.squadRoles[p.id]})` : ''}
                                                    </span>
                                                    <strong>₹{p.price}</strong>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="auction-mini-squad-empty">No players bought yet</div>
                                    )}
                                </Card>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* TAB 3: MANAGE MY PURCHASED SQUAD */}
            {effectiveTab === 'squad' && (
                <Card className="auction-owner-squad-card">
                    <div className="auction-section-header">
                        <h3 className="auction-section-title">{myTeam.name} — Purchased Squad</h3>
                        <span className="auction-count-pill">{myBoughtPlayers.length} Players</span>
                    </div>

                    {myBoughtPlayers.length === 0 ? (
                        <div className="auction-rooms-empty">
                            You haven&apos;t purchased any players yet. Switch to Live Bid when bidding opens!
                        </div>
                    ) : (
                        <div className="auction-owner-squad-list">
                            {myBoughtPlayers.map((p, index) => (
                                <div key={p.id || index} className="auction-owner-squad-row">
                                    <div className="auction-owner-squad-player">
                                        <span className="auction-squad-index">#{index + 1}</span>
                                        <div>
                                            <div className="auction-player-name">{p.name}</div>
                                            <div className="auction-player-sub">Bought for ₹{p.price}</div>
                                        </div>
                                    </div>
                                    <select
                                        className="auction-select mini"
                                        value={squadRolesDraft[p.id] || ''}
                                        onChange={(e) => handleRoleChange(p.id, e.target.value)}
                                        aria-label={`Squad role for ${p.name}`}
                                    >
                                        {SQUAD_ROLE_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                                        ))}
                                    </select>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="auction-owner-notes-box">
                        <label className="auction-owner-notes-lbl" htmlFor="team-owner-notes">
                            Squad Strategy &amp; Lineup Notes
                        </label>
                        <textarea
                            id="team-owner-notes"
                            className="auction-owner-notes-input"
                            rows={3}
                            placeholder="e.g. Opening pair, death bowling plan, target remaining budget..."
                            value={squadNotesDraft}
                            onChange={(e) => setEditedNotes(e.target.value)}
                        />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.75rem' }}>
                        <Button
                            type="button"
                            disabled={savingSquad}
                            onClick={handleSaveSquadManagement}
                        >
                            {savingSquad ? 'Saving...' : 'Save Squad Plan'}
                        </Button>
                    </div>
                </Card>
            )}

            {openedTeamId && (
                <AuctionTeamDetailModal
                    team={teams.find((t) => t.id === openedTeamId) || null}
                    auction={auction}
                    allMatches={allMatches}
                    isLeading={highestTeam?.id === openedTeamId}
                    onClose={() => setOpenedTeamId(null)}
                />
            )}
        </div>
    );
};
