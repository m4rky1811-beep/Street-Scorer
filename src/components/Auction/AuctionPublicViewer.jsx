import React, { useEffect, useMemo, useState } from 'react';
import { matchesDB } from '../../utils/db';
import { fetchPublicMatches } from '../../utils/syncService';
import { computeCareerStatsFromMatches } from '../../utils/playerStats';
import {
    computeSecondsLeft,
    createInitialLiveState
} from '../../utils/auctionRoomService';
import { Card, TeamAvatar } from '../Common';
import { AuctionTeamDetailModal } from './AuctionTeamDetailModal';
import './AuctionPublicViewer.css';

export const AuctionPublicViewer = ({ auction }) => {
    const { teams = [], players = [], currentPlayerIndex = 0, config = {} } = auction;
    const isCompleted = auction.status === 'RESULTS';

    const [activeTab, setActiveTab] = useState(() => (isCompleted ? 'teams' : 'live'));
    const [ledgerFilter, setLedgerFilter] = useState('all');
    const [allMatches, setAllMatches] = useState([]);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [openedTeamId, setOpenedTeamId] = useState(null);

    const effectiveTab = isCompleted && activeTab === 'live' ? 'teams' : activeTab;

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

    const counts = useMemo(() => {
        let sold = 0;
        let unsold = 0;
        players.forEach((p, idx) => {
            if (p.status === 'SOLD') sold += 1;
            else if (isCompleted || idx < currentPlayerIndex) unsold += 1;
        });
        const remaining = Math.max(0, players.length - sold - unsold);
        return { sold, unsold, remaining };
    }, [players, currentPlayerIndex, isCompleted]);

    const filteredLedgerPlayers = useMemo(() => {
        return players.map((p, idx) => {
            let derivedStatus = 'UPCOMING';
            if (p.status === 'SOLD') derivedStatus = 'SOLD';
            else if (isCompleted || idx < currentPlayerIndex) derivedStatus = 'UNSOLD';
            else if (idx === currentPlayerIndex) derivedStatus = 'ON BLOCK';
            return { ...p, derivedStatus, orderIndex: idx };
        }).filter((p) => {
            if (ledgerFilter === 'sold') return p.derivedStatus === 'SOLD';
            if (ledgerFilter === 'unsold') return p.derivedStatus === 'UNSOLD';
            if (ledgerFilter === 'upcoming') return p.derivedStatus === 'UPCOMING' || p.derivedStatus === 'ON BLOCK';
            return true;
        });
    }, [players, currentPlayerIndex, isCompleted, ledgerFilter]);

    const highestTeam = liveState.highestBidderIndex !== null ? teams[liveState.highestBidderIndex] : null;
    const bidStack = liveState.bidStack || [];
    const isAlreadySold = Boolean(
        currentPlayer &&
        (currentPlayer.status === 'SOLD' || teams.some((t) => (t.players || []).some((p) => p.id === currentPlayer.id)))
    );
    const progressPct = players.length > 0
        ? Math.min(100, Math.round(((isCompleted ? players.length : currentPlayerIndex + 1) / players.length) * 100))
        : 0;

    return (
        <div className="auction-viewer-wrap">
            {/* Public Viewer Header Card */}
            <Card className="auction-progress-card">
                <div className="auction-progress-top">
                    <div className="auction-progress-title">
                        <span className="auction-role-tag viewer">PUBLIC VIEWER • READ-ONLY</span>
                        <span>{auction.name || 'Live Auction'}</span>
                        {auction.roomCode && (
                            <span className="auction-stat-chip">Room: {auction.roomCode}</span>
                        )}
                    </div>
                    <div className="auction-progress-counts">
                        <span className="auction-stat-chip">
                            {isCompleted ? 'Completed' : `Player ${Math.min(currentPlayerIndex + 1, players.length)}/${players.length}`}
                        </span>
                        <span className="auction-stat-chip sold">Sold: {counts.sold}</span>
                        <span className="auction-stat-chip unsold">Unsold: {counts.unsold}</span>
                    </div>
                </div>
                <div className="auction-progress-bar-track" aria-hidden="true">
                    <div className="auction-progress-bar-fill" style={{ width: `${progressPct}%` }} />
                </div>
            </Card>

            {/* Viewer Sub-tabs */}
            <div className="auction-subtabs">
                {!isCompleted && (
                    <button
                        type="button"
                        className={`auction-subtab ${effectiveTab === 'live' ? 'active' : ''}`}
                        onClick={() => setActiveTab('live')}
                    >
                        Live Stage
                    </button>
                )}
                <button
                    type="button"
                    className={`auction-subtab ${effectiveTab === 'teams' ? 'active' : ''}`}
                    onClick={() => setActiveTab('teams')}
                >
                    {isCompleted ? `Completed Squads (${teams.length})` : `Teams & Squads (${teams.length})`}
                </button>
                <button
                    type="button"
                    className={`auction-subtab ${effectiveTab === 'prices' ? 'active' : ''}`}
                    onClick={() => setActiveTab('prices')}
                >
                    Sold Prices ({players.length})
                </button>
            </div>

            {/* TAB 1: LIVE STAGE */}
            {effectiveTab === 'live' && !isCompleted && (
                <>
                    {currentPlayer ? (
                        <Card className="auction-spotlight-card">
                            <div className="auction-spotlight-top">
                                <TeamAvatar
                                    name={currentPlayer.name}
                                    logoUrl={currentPlayer.profilePhotoUrl || currentPlayer.photoUrl || null}
                                    size="70px"
                                    fontSize="1.6rem"
                                />
                                <div className="auction-spotlight-identity">
                                    <div className="auction-spotlight-badges">
                                        <span className={`auction-status-badge ${isAlreadySold ? 'sold' : 'live'}`}>
                                            {isAlreadySold
                                                ? `SOLD • ₹${currentPlayer.bid}`
                                                : liveState.biddingOpen
                                                    ? 'BIDDING LIVE'
                                                    : 'UP NEXT'}
                                        </span>
                                        <span className="auction-base-pill">Base: ₹{playerBasePrice}</span>
                                        {currentPlayer.priceCategory && (
                                            <span className="auction-base-pill">{currentPlayer.priceCategory}</span>
                                        )}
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
                                Waiting for the next player...
                            </div>
                        </Card>
                    )}

                    <div className="auction-bid-timer-grid">
                        <Card className="auction-bid-banner">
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
                                        <span>Leading: {highestTeam.name}</span>
                                    </>
                                ) : (
                                    <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                                        {liveState.biddingOpen ? 'Awaiting opening bid' : 'Waiting for Organizer'}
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
                                Live spectator timer
                            </div>
                        </Card>
                    </div>

                    {/* Live Bids Feed */}
                    <Card className="auction-increment-card">
                        <div className="auction-section-header" style={{ marginBottom: '0.45rem' }}>
                            <h3 className="auction-section-title">Live Bids</h3>
                            <span className="auction-stat-chip">{bidStack.length} Bids</span>
                        </div>
                        {bidStack.length === 0 ? (
                            <div className="auction-rooms-empty">
                                No bids placed yet for {currentPlayer?.name || 'current player'}.
                            </div>
                        ) : (
                            <div className="auction-bid-feed-list">
                                {[...bidStack].reverse().map((entry, i) => (
                                    <div key={entry.id || i} className="auction-bid-feed-row">
                                        <div className="auction-bid-feed-left">
                                            <strong>{entry.teamName}</strong>
                                            {entry.delta > 0 && (
                                                <span className="auction-bid-delta">+₹{entry.delta}</span>
                                            )}
                                        </div>
                                        <div className="auction-bid-feed-amount">₹{entry.resultingBid}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>
                </>
            )}

            {/* TAB 2: TEAMS & COMPLETED SQUADS */}
            {effectiveTab === 'teams' && (
                <div className="auction-viewer-teams-grid">
                    {teams.map((team) => {
                        const bought = team.players || [];
                        const spent = bought.reduce((s, p) => s + (Number(p?.price) || 0), 0);
                        const isLeading = !isCompleted && highestTeam?.id === team.id;
                        return (
                            <Card
                                key={team.id}
                                className={`auction-viewer-team-card ${isLeading ? 'leading' : ''}`}
                                style={{ cursor: 'pointer' }}
                                onClick={() => setOpenedTeamId(team.id)}
                            >
                                <div className="auction-team-card-head">
                                    <div className="auction-team-card-id">
                                        <TeamAvatar
                                            name={team.name}
                                            logoUrl={team.logoUrl}
                                            color={team.color}
                                            size="38px"
                                            fontSize="0.92rem"
                                        />
                                        <div>
                                            <div className="auction-owner-name-row">
                                                <h3 className="auction-team-card-name">{team.name}</h3>
                                                {isLeading && <span className="auction-leading-tag">LEADING</span>}
                                            </div>
                                            <div className="auction-team-card-meta">
                                                Purse Left: <strong>₹{team.purse}</strong> • Spent: ₹{spent} • {bought.length} players
                                            </div>
                                        </div>
                                    </div>
                                    <span className="auction-open-team-hint">View ›</span>
                                </div>

                                {bought.length === 0 ? (
                                    <div className="auction-mini-squad-empty">No players acquired yet.</div>
                                ) : (
                                    <div className="auction-mini-squad-list">
                                        {bought.map((p, idx) => (
                                            <div key={p.id || idx} className="auction-mini-squad-row">
                                                <span>
                                                    {p.name}
                                                    {team.squadRoles?.[p.id] ? ` • ${team.squadRoles[p.id]}` : ''}
                                                </span>
                                                <strong>₹{p.price}</strong>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Card>
                        );
                    })}
                </div>
            )}

            {/* TAB 3: SOLD & UNSOLD PRICES LEDGER */}
            {effectiveTab === 'prices' && (
                <Card className="auction-viewer-ledger-card">
                    <div className="auction-section-header">
                        <h3 className="auction-section-title">Player Prices &amp; Status</h3>
                        <div className="auction-viewer-filters">
                            {[
                                ['all', 'All'],
                                ['sold', 'Sold'],
                                ['unsold', 'Unsold'],
                                ['upcoming', 'Upcoming']
                            ].map(([key, label]) => (
                                <button
                                    key={key}
                                    type="button"
                                    className={`auction-mini-btn ${ledgerFilter === key ? 'active' : ''}`}
                                    onClick={() => setLedgerFilter(key)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="auction-viewer-ledger-list">
                        {filteredLedgerPlayers.length === 0 ? (
                            <div className="auction-rooms-empty">No players match this filter.</div>
                        ) : (
                            filteredLedgerPlayers.map((p) => (
                                <div key={p.id || p.orderIndex} className="auction-viewer-ledger-row">
                                    <div>
                                        <div className="auction-player-name">{p.name}</div>
                                        <div className="auction-player-sub">
                                            Base: ₹{p.basePrice ?? config.basePrice ?? 0}
                                            {p.soldTo ? ` • Sold to ${p.soldTo}` : ''}
                                        </div>
                                    </div>
                                    <div className="auction-viewer-ledger-right">
                                        {p.derivedStatus === 'SOLD' ? (
                                            <span className="auction-viewer-price sold">₹{p.bid}</span>
                                        ) : p.derivedStatus === 'ON BLOCK' ? (
                                            <span className="auction-viewer-price live">ON BLOCK</span>
                                        ) : p.derivedStatus === 'UNSOLD' ? (
                                            <span className="auction-viewer-price unsold">UNSOLD</span>
                                        ) : (
                                            <span className="auction-viewer-price upcoming">UPCOMING</span>
                                        )}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </Card>
            )}
            {openedTeamId && (
                <AuctionTeamDetailModal
                    team={teams.find((t) => t.id === openedTeamId) || null}
                    auction={auction}
                    allMatches={allMatches}
                    isLeading={!isCompleted && highestTeam?.id === openedTeamId}
                    onClose={() => setOpenedTeamId(null)}
                />
            )}
        </div>
    );
};
