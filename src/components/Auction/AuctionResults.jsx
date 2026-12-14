import React, { useEffect, useMemo, useState } from 'react';
import { matchesDB } from '../../utils/db';
import { fetchPublicMatches } from '../../utils/syncService';
import { computeCareerStatsFromMatches } from '../../utils/playerStats';
import { usePlayerMap } from '../../hooks/usePlayers';
import { Button, Card, ConfirmDialog, Input, TeamAvatar } from '../Common';
import './AuctionResults.css';

export const AuctionResults = ({
    auction,
    onReset,
    onReAuction,
    onUndoLastDecision,
    onConvertToTournament,
    onOpenConvertedTournament
}) => {
    const { teams = [], players = [], config = {}, history = [] } = auction;
    const { resolvePlayer } = usePlayerMap();
    const isNewTournamentAuction = auction.mode === 'new-tournament';
    const isConverted = Boolean(auction.convertedTournamentId);

    const [copyStatus, setCopyStatus] = useState('Copy Results');
    const [allMatches, setAllMatches] = useState([]);
    const [selectedUnsoldIds, setSelectedUnsoldIds] = useState(() => new Set());
    const [reAuctionConfirmOpen, setReAuctionConfirmOpen] = useState(false);
    const [undoConfirmOpen, setUndoConfirmOpen] = useState(false);

    // Phase 3: Squad finalization & tournament configuration (new-tournament mode only)
    const [maxSquadSize, setMaxSquadSize] = useState(15);
    const [tourConfig, setTourConfig] = useState(() => ({
        name: auction.tournamentMeta?.name || auction.tournamentName || '',
        description: auction.tournamentMeta?.description || '',
        format: 'LEAGUE',
        numGroups: 2,
        matchFormat: 'T20',
        matchOvers: 20,
        ballType: 'TENNIS',
        organizerName: auction.tournamentMeta?.organizerName || '',
        season: auction.tournamentMeta?.season || '',
        groundName: auction.tournamentMeta?.groundName || '',
        groundLocation: auction.tournamentMeta?.groundLocation || '',
        startDate: '',
        endDate: ''
    }));
    const [conversionError, setConversionError] = useState('');
    const [isConverting, setIsConverting] = useState(false);

    // Load eligible matches once for career stats on registered players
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

    const auctionPlayersById = useMemo(() => {
        const map = new Map();
        players.forEach((p) => {
            if (p?.id) map.set(p.id, p);
        });
        return map;
    }, [players]);

    const getPlayerMeta = (playerId, fallbackEntry = null) => {
        const stored = auctionPlayersById.get(playerId);
        if (stored) return stored;
        const legacy = resolvePlayer(playerId);
        if (legacy && legacy.name && legacy.name !== 'Unknown') return legacy;
        return {
            id: playerId,
            name: fallbackEntry?.name || 'Player',
            isRegistered: false
        };
    };

    const getCareerSummary = (playerMeta) => {
        if (!playerMeta?.id) return null;
        if (allMatches.length > 0 && playerMeta.isRegistered !== false) {
            const { stats } = computeCareerStatsFromMatches(allMatches, playerMeta.id);
            if (stats.matches > 0 || stats.batting.runs > 0 || stats.bowling.wickets > 0) {
                return {
                    matches: stats.matches || 0,
                    runs: stats.batting?.runs || 0,
                    wickets: stats.bowling?.wickets || 0
                };
            }
        }
        if (playerMeta.stats) {
            const bat = playerMeta.stats.batting || {};
            const bowl = playerMeta.stats.bowling || {};
            return {
                matches: playerMeta.stats.matches ?? Math.max(bat.innings || 0, bowl.innings || 0),
                runs: bat.runs || 0,
                wickets: bowl.wickets || 0
            };
        }
        return null;
    };

    // Deduplicated sold & unsold pools
    const { soldPlayers, unsoldPlayers } = useMemo(() => {
        const teamOwnedIds = new Set();
        teams.forEach((t) => {
            (t.players || []).forEach((p) => {
                if (p?.id) teamOwnedIds.add(p.id);
            });
        });

        const sold = [];
        const unsold = [];
        const seenSold = new Set();
        const seenUnsold = new Set();

        players.forEach((p) => {
            if (!p?.id) return;
            if (p.status === 'SOLD' || teamOwnedIds.has(p.id)) {
                if (!seenSold.has(p.id)) {
                    seenSold.add(p.id);
                    sold.push(p);
                }
            } else if (!seenUnsold.has(p.id)) {
                seenUnsold.add(p.id);
                unsold.push(p);
            }
        });

        return { soldPlayers: sold, unsoldPlayers: unsold };
    }, [players, teams]);

    // Keep selected unsold IDs synced with available unsold players
    useEffect(() => {
        setSelectedUnsoldIds(new Set(unsoldPlayers.map((p) => p.id)));
    }, [unsoldPlayers]);

    const totalSpending = useMemo(() => (
        teams.reduce(
            (sum, team) => sum + (team.players || []).reduce((tSum, p) => tSum + (Number(p?.price) || 0), 0),
            0
        )
    ), [teams]);

    const activityHistory = useMemo(() => {
        if (!Array.isArray(history) || history.length === 0) return [];
        const entries = [];
        for (let i = 0; i < history.length; i += 1) {
            const prevSnap = history[i];
            const nextSnap = i + 1 < history.length ? history[i + 1] : auction;
            const prevPlayer = prevSnap?.players?.[prevSnap?.currentPlayerIndex];
            if (!prevPlayer) continue;

            const decidedId = prevPlayer.id;
            const nextPlayer = decidedId
                ? (nextSnap?.players || []).find((p) => p?.id === decidedId)
                : nextSnap?.players?.[prevSnap?.currentPlayerIndex];

            let teamMatch = null;
            if (decidedId && Array.isArray(nextSnap?.teams)) {
                for (const team of nextSnap.teams) {
                    const bought = (team?.players || []).find((p) => p?.id === decidedId);
                    if (bought) {
                        teamMatch = { teamName: team.name || null, price: Number(bought.price) || 0 };
                        break;
                    }
                }
            }

            const resolvedPlayer = nextPlayer || prevPlayer;
            const isSold = resolvedPlayer?.status === 'SOLD' || Boolean(teamMatch);

            entries.push({
                order: i + 1,
                id: `${decidedId || i}-${i}`,
                name: resolvedPlayer?.name || prevPlayer.name || 'Player',
                status: isSold ? 'SOLD' : 'UNSOLD',
                soldTo: isSold ? (resolvedPlayer?.soldTo || teamMatch?.teamName || null) : null,
                bid: isSold ? (Number(resolvedPlayer?.bid ?? teamMatch?.price) || 0) : 0
            });
        }
        return entries;
    }, [history, auction]);

    const lastHistoryEntry = activityHistory.length > 0 ? activityHistory[activityHistory.length - 1] : null;
    const canUndoFinal = Boolean(!isConverted && onUndoLastDecision && Array.isArray(history) && history.length > 0);

    const resolvedMaxSquad = Math.max(2, Number(maxSquadSize) || 15);
    const oversizedTeams = useMemo(
        () => teams.filter((t) => (t.players || []).length > resolvedMaxSquad),
        [teams, resolvedMaxSquad]
    );
    const underMinimumTeams = useMemo(
        () => teams.filter((t) => (t.players || []).length < 2),
        [teams]
    );

    const handleCreateTournamentSubmit = async (e) => {
        e.preventDefault();
        if (!isNewTournamentAuction || !onConvertToTournament || isConverting) return;
        setConversionError('');

        if (!String(tourConfig.name || '').trim()) {
            setConversionError('Please enter a tournament name.');
            return;
        }
        if (oversizedTeams.length > 0) {
            setConversionError(
                `Increase max squad size: ${oversizedTeams.map((t) => `${t.name} (${(t.players || []).length})`).join(', ')} exceed ${resolvedMaxSquad} players.`
            );
            return;
        }
        const isGroupLeague = tourConfig.format === 'LEAGUE_KNOCKOUT';
        const minTeams = isGroupLeague ? (Math.max(2, Number(tourConfig.numGroups) || 2) * 2) : 2;
        if (teams.length < minTeams) {
            setConversionError(`At least ${minTeams} teams are required for the selected tournament format.`);
            return;
        }
        if (tourConfig.startDate && tourConfig.endDate && new Date(tourConfig.endDate) < new Date(tourConfig.startDate)) {
            setConversionError('Tournament end date must be on or after the start date.');
            return;
        }

        setIsConverting(true);
        try {
            await onConvertToTournament(tourConfig);
        } catch (err) {
            setConversionError(err?.message || 'Could not create the tournament. You can safely retry.');
        } finally {
            setIsConverting(false);
        }
    };

    const basePriceSummary = useMemo(() => {
        const prices = players
            .map((p) => (p?.basePrice !== undefined && p?.basePrice !== null ? Number(p.basePrice) : null))
            .filter((val) => val !== null && Number.isFinite(val) && val >= 0);

        if (prices.length === 0) {
            return { value: `₹${Number(config.basePrice) || 0}`, label: 'Base Price' };
        }
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        if (min === max) {
            return { value: `₹${min}`, label: 'Base Price' };
        }
        return { value: `₹${min}–₹${max}`, label: 'Base Range' };
    }, [players, config.basePrice]);

    const toggleUnsoldSelection = (playerId) => {
        setSelectedUnsoldIds((prev) => {
            const next = new Set(prev);
            if (next.has(playerId)) next.delete(playerId);
            else next.add(playerId);
            return next;
        });
    };

    const handleCopy = () => {
        const title = auction.name || (auction.tournamentName ? `${auction.tournamentName} Auction` : 'Auction Results Summary');
        let text = `🏏 *${title}* 🏏\n`;
        if (auction.tournamentName) {
            text += `Tournament: ${auction.tournamentName}\n`;
        }
        text += `Sold: ${soldPlayers.length}/${players.length} | Total Spend: ₹${totalSpending}\n\n`;

        teams.forEach((team) => {
            const teamPlayers = team.players || [];
            const spent = teamPlayers.reduce((sum, p) => sum + (Number(p?.price) || 0), 0);
            text += `*${team.name.toUpperCase()}*\n`;
            text += `Spent: ₹${spent} | Purse Left: ₹${team.purse} | Players: ${teamPlayers.length}\n`;
            if (teamPlayers.length > 0) {
                teamPlayers.forEach((p) => {
                    const meta = getPlayerMeta(p.id, p);
                    text += `- ${meta.name}${meta.username ? ` (@${meta.username})` : ''} (₹${p.price})\n`;
                });
            } else {
                text += `(No players bought)\n`;
            }
            text += '\n';
        });

        if (unsoldPlayers.length > 0) {
            text += '*UNSOLD PLAYERS*\n';
            text += unsoldPlayers.map((p) => p.name).join(', ') + '\n\n';
        }

        text += 'Generated by StreetScorer 🔥';

        navigator.clipboard.writeText(text).then(() => {
            setCopyStatus('✅ Copied!');
            setTimeout(() => setCopyStatus('Copy Results'), 2000);
        });
    };

    const resolvedAuctionTitle = auction.name
        || (auction.tournamentName ? `${auction.tournamentName} Auction` : 'Player Auction');

    return (
        <div className="auction-results-wrap">
            {/* 1. Auction Summary Dashboard */}
            <Card className="auction-results-card">
                <div className="auction-summary-header">
                    <div>
                        <h2 className="auction-summary-title">{resolvedAuctionTitle}</h2>
                        <div className="auction-summary-badges">
                            <span className="auction-results-pill completed">
                                {auction.status === 'RESULTS' ? 'Completed' : auction.status || 'Completed'}
                            </span>
                            <span className={`auction-results-pill ${auction.mode === 'tournament' ? 'tournament' : ''}`}>
                                {auction.mode === 'tournament' && auction.tournamentName
                                    ? `Tournament • ${auction.tournamentName}`
                                    : 'Independent Auction'}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="auction-summary-grid">
                    <div className="auction-summary-metric">
                        <div className="auction-summary-metric-val">{players.length}</div>
                        <div className="auction-summary-metric-lbl">Total Players</div>
                    </div>
                    <div className="auction-summary-metric">
                        <div className="auction-summary-metric-val" style={{ color: '#22c55e' }}>{soldPlayers.length}</div>
                        <div className="auction-summary-metric-lbl">Players Sold</div>
                    </div>
                    <div className="auction-summary-metric">
                        <div className="auction-summary-metric-val" style={{ color: '#f59e0b' }}>{unsoldPlayers.length}</div>
                        <div className="auction-summary-metric-lbl">Players Unsold</div>
                    </div>
                    <div className="auction-summary-metric">
                        <div className="auction-summary-metric-val">₹{totalSpending}</div>
                        <div className="auction-summary-metric-lbl">Total Spending</div>
                    </div>
                    <div className="auction-summary-metric">
                        <div className="auction-summary-metric-val">{teams.length}</div>
                        <div className="auction-summary-metric-lbl">Teams</div>
                    </div>
                    <div className="auction-summary-metric">
                        <div className="auction-summary-metric-val">{basePriceSummary.value}</div>
                        <div className="auction-summary-metric-lbl">{basePriceSummary.label}</div>
                    </div>
                </div>

                <div className="auction-results-actions">
                    <Button type="button" onClick={handleCopy} variant="secondary">
                        {copyStatus}
                    </Button>
                    {canUndoFinal && (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setUndoConfirmOpen(true)}
                        >
                            ↩ Undo Final Decision
                        </Button>
                    )}
                    <Button type="button" variant="secondary" onClick={onReset}>
                        Clear &amp; New Auction
                    </Button>
                </div>
            </Card>

            {/* 2. Team-wise Squads */}
            <div className="auction-squads-grid">
                {teams.map((team, idx) => {
                    const teamPlayers = team.players || [];
                    const teamSpent = teamPlayers.reduce((sum, p) => sum + (Number(p?.price) || 0), 0);
                    return (
                        <Card
                            key={team.id || idx}
                            className="auction-squad-card"
                            style={{ borderLeftColor: team.color || 'var(--primary)' }}
                        >
                            <div className="auction-squad-header">
                                <div className="auction-squad-team-id">
                                    <TeamAvatar
                                        name={team.name}
                                        logoUrl={team.logoUrl}
                                        color={team.color}
                                        size="42px"
                                        fontSize="1rem"
                                    />
                                    <div>
                                        <h3 className="auction-squad-team-name">{team.name}</h3>
                                        <div className="auction-squad-team-sub">
                                            {teamPlayers.length} {teamPlayers.length === 1 ? 'Player' : 'Players'} Purchased
                                        </div>
                                    </div>
                                </div>

                                <div className="auction-squad-finance">
                                    <div className="auction-finance-box">
                                        <div className="auction-finance-lbl">Spent</div>
                                        <div className="auction-finance-val spent">₹{teamSpent}</div>
                                    </div>
                                    <div className="auction-finance-box">
                                        <div className="auction-finance-lbl">Purse Left</div>
                                        <div className="auction-finance-val left">₹{team.purse}</div>
                                    </div>
                                </div>
                            </div>

                            {teamPlayers.length === 0 ? (
                                <p className="auction-empty-note">No players bought.</p>
                            ) : (
                                <div className="auction-squad-players">
                                    {teamPlayers.map((p, pIdx) => {
                                        const meta = getPlayerMeta(p.id, p);
                                        const stats = getCareerSummary(meta);
                                        const avatarUrl = meta.profilePhotoUrl || meta.photoUrl || meta.avatarUrl || null;
                                        return (
                                            <div key={p.id || pIdx} className="auction-squad-player-card">
                                                <div className="auction-squad-player-left">
                                                    <TeamAvatar
                                                        name={meta.name}
                                                        logoUrl={avatarUrl}
                                                        size="34px"
                                                        fontSize="0.85rem"
                                                    />
                                                    <div className="auction-squad-player-meta">
                                                        <div className="auction-squad-player-name">{meta.name}</div>
                                                        <div className="auction-squad-player-sub">
                                                            {meta.username
                                                                ? `@${meta.username}`
                                                                : meta.isRegistered
                                                                    ? 'Registered'
                                                                    : 'Guest / Manual'}
                                                        </div>
                                                        {stats && (
                                                            <div className="auction-squad-player-stats">
                                                                {stats.matches}M • {stats.runs}R • {stats.wickets}W
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <span className="auction-price-tag">₹{p.price}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </Card>
                    );
                })}
            </div>

            {/* 3. Sold Players */}
            <Card className="auction-results-card">
                <div className="auction-section-head">
                    <h3 className="auction-section-heading">Sold Players ({soldPlayers.length})</h3>
                </div>
                {soldPlayers.length === 0 ? (
                    <p className="auction-empty-note">No players were sold in this auction.</p>
                ) : (
                    <div className="auction-pool-list">
                        {soldPlayers.map((p) => {
                            const avatarUrl = p.profilePhotoUrl || p.photoUrl || p.avatarUrl || null;
                            const base = Number(p.basePrice ?? config.basePrice ?? 0) || 0;
                            const tierTag = p.isCustomPrice ? 'Custom' : p.priceCategory || null;
                            return (
                                <div key={p.id} className="auction-pool-row">
                                    <div className="auction-squad-player-left">
                                        <TeamAvatar
                                            name={p.name}
                                            logoUrl={avatarUrl}
                                            size="34px"
                                            fontSize="0.85rem"
                                        />
                                        <div className="auction-squad-player-meta">
                                            <div className="auction-squad-player-name">{p.name}</div>
                                            <div className="auction-squad-player-sub">
                                                {p.username ? `@${p.username} • ` : ''}Sold to {p.soldTo || 'Team'} • Base ₹{base}{tierTag ? ` (${tierTag})` : ''}
                                            </div>
                                        </div>
                                    </div>
                                    <span className="auction-price-tag">₹{p.bid || 0}</span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>

            {/* 4. Unsold Players & Selective Re-auction */}
            <Card className="auction-results-card">
                <div className="auction-section-head">
                    <h3 className="auction-section-heading">Unsold Players ({unsoldPlayers.length})</h3>
                    {unsoldPlayers.length > 0 && !isConverted && (
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <Button
                                type="button"
                                variant="secondary"
                                style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
                                onClick={() => {
                                    if (selectedUnsoldIds.size === unsoldPlayers.length) {
                                        setSelectedUnsoldIds(new Set());
                                    } else {
                                        setSelectedUnsoldIds(new Set(unsoldPlayers.map((p) => p.id)));
                                    }
                                }}
                            >
                                {selectedUnsoldIds.size === unsoldPlayers.length ? 'Deselect All' : 'Select All'}
                            </Button>
                            <Button
                                type="button"
                                disabled={selectedUnsoldIds.size === 0}
                                style={{ padding: '0.35rem 0.85rem', fontSize: '0.78rem' }}
                                onClick={() => setReAuctionConfirmOpen(true)}
                            >
                                Re-auction Selected ({selectedUnsoldIds.size})
                            </Button>
                        </div>
                    )}
                </div>

                {unsoldPlayers.length === 0 ? (
                    <p className="auction-empty-note">Every player in the pool has been sold.</p>
                ) : (
                    <div className="auction-pool-list">
                        {unsoldPlayers.map((p) => {
                            const isChecked = selectedUnsoldIds.has(p.id);
                            const avatarUrl = p.profilePhotoUrl || p.photoUrl || p.avatarUrl || null;
                            const base = Number(p.basePrice ?? config.basePrice ?? 0) || 0;
                            return (
                                <label
                                    key={p.id}
                                    className={`auction-pool-row selectable ${isChecked ? 'selected' : ''}`}
                                >
                                    <div className="auction-squad-player-left">
                                        <input
                                            type="checkbox"
                                            className="auction-pool-check"
                                            checked={isChecked}
                                            onChange={() => toggleUnsoldSelection(p.id)}
                                        />
                                        <TeamAvatar
                                            name={p.name}
                                            logoUrl={avatarUrl}
                                            size="34px"
                                            fontSize="0.85rem"
                                        />
                                        <div className="auction-squad-player-meta">
                                            <div className="auction-squad-player-name">{p.name}</div>
                                            <div className="auction-squad-player-sub">
                                                {p.username ? `@${p.username} • ` : ''}Base Price: ₹{base}{p.isCustomPrice ? ' (Custom)' : p.priceCategory ? ` (${p.priceCategory})` : ''}
                                            </div>
                                        </div>
                                    </div>
                                    <span className="auction-unsold-badge">UNSOLD</span>
                                </label>
                            );
                        })}
                    </div>
                )}
            </Card>

            {/* 5. Auction History */}
            <Card className="auction-results-card">
                <div className="auction-section-head">
                    <h3 className="auction-section-heading">Auction Activity History</h3>
                    <span className="auction-results-pill">{activityHistory.length} Decisions</span>
                </div>

                {activityHistory.length === 0 ? (
                    <p className="auction-empty-note">
                        No decision history recorded for this auction.
                    </p>
                ) : (
                    <div className="auction-history-list">
                        {activityHistory.map((item) => (
                            <div key={item.id} className="auction-history-item">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                                    <span className="auction-history-order">#{item.order}</span>
                                    <div style={{ minWidth: 0 }}>
                                        <div className="auction-squad-player-name">{item.name}</div>
                                        <div className="auction-squad-player-sub">
                                            {item.status === 'SOLD'
                                                ? `Sold to ${item.soldTo || 'Team'}`
                                                : 'Passed / Unsold'}
                                        </div>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                                    {item.status === 'SOLD' && (
                                        <span className="auction-price-tag">₹{item.bid}</span>
                                    )}
                                    <span className={item.status === 'SOLD' ? 'auction-sold-badge' : 'auction-unsold-badge'}>
                                        {item.status}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            {/* Phase 3: Squad Finalization & Tournament Creation (new-tournament mode only) */}
            {isNewTournamentAuction && (
                <Card className="auction-results-card">
                    {isConverted ? (
                        <div className="auction-converted-banner">
                            <div>
                                <h3 className="auction-section-heading" style={{ marginBottom: '0.25rem' }}>
                                    Tournament Created: {auction.tournamentName || tourConfig.name}
                                </h3>
                                <p className="auction-squad-player-sub" style={{ margin: 0 }}>
                                    {auction.convertedCloudSynced
                                        ? 'Teams and tournament synced to cloud. Open Tournament Detail to generate fixtures and start matches.'
                                        : 'Saved locally. Open Tournament Detail to view teams and generate fixtures.'}
                                </p>
                            </div>
                            <Button type="button" onClick={onOpenConvertedTournament}>
                                Open Tournament
                            </Button>
                        </div>
                    ) : (
                        <form onSubmit={handleCreateTournamentSubmit} className="auction-tour-convert-form">
                            <div className="auction-section-head">
                                <h3 className="auction-section-heading">Finalize Squads &amp; Create Tournament</h3>
                                <span className="auction-results-pill tournament">
                                    {teams.length} Teams Ready
                                </span>
                            </div>

                            <div className="auction-squad-check-box">
                                <Input
                                    label="Maximum Squad Size per Team"
                                    type="number"
                                    min="2"
                                    max="30"
                                    value={maxSquadSize}
                                    onChange={(e) => setMaxSquadSize(e.target.value)}
                                />

                                {oversizedTeams.length > 0 && (
                                    <div className="auction-inline-alert error">
                                        Exceeds max squad size ({resolvedMaxSquad}):{' '}
                                        {oversizedTeams.map((t) => `${t.name} (${(t.players || []).length})`).join(', ')}.
                                    </div>
                                )}

                                {underMinimumTeams.length > 0 && (
                                    <div className="auction-inline-alert warning">
                                        Note: {underMinimumTeams.map((t) => `${t.name} (${(t.players || []).length})`).join(', ')}{' '}
                                        {underMinimumTeams.length === 1 ? 'has' : 'have'} fewer than 2 players. You can still create the tournament, but matches cannot start for {underMinimumTeams.length === 1 ? 'this team' : 'these teams'} until at least 2 players are in the roster.
                                    </div>
                                )}
                            </div>

                            <Input
                                label="Tournament Name *"
                                value={tourConfig.name}
                                onChange={(e) => setTourConfig((prev) => ({ ...prev, name: e.target.value }))}
                                placeholder="Tournament Name"
                                required
                            />

                            <div className="auction-tour-config-grid">
                                <div className="input-group" style={{ marginBottom: '0.75rem' }}>
                                    <label className="auction-field-label">Tournament Format</label>
                                    <select
                                        className="auction-results-select"
                                        value={tourConfig.format}
                                        onChange={(e) => setTourConfig((prev) => ({ ...prev, format: e.target.value }))}
                                    >
                                        <option value="LEAGUE">League (Round Robin)</option>
                                        <option value="KNOCKOUT">Knockout</option>
                                        <option value="LEAGUE_KNOCKOUT">Groups + Knockout</option>
                                    </select>
                                </div>

                                {tourConfig.format === 'LEAGUE_KNOCKOUT' && (
                                    <div className="input-group" style={{ marginBottom: '0.75rem' }}>
                                        <label className="auction-field-label">Number of Groups</label>
                                        <select
                                            className="auction-results-select"
                                            value={tourConfig.numGroups}
                                            onChange={(e) => setTourConfig((prev) => ({ ...prev, numGroups: Number(e.target.value) }))}
                                        >
                                            <option value={2}>2 Groups</option>
                                            <option value={3}>3 Groups</option>
                                            <option value={4}>4 Groups</option>
                                        </select>
                                    </div>
                                )}

                                <div className="input-group" style={{ marginBottom: '0.75rem' }}>
                                    <label className="auction-field-label">Match Format</label>
                                    <select
                                        className="auction-results-select"
                                        value={tourConfig.matchFormat}
                                        onChange={(e) => {
                                            const fmt = e.target.value;
                                            const defaultOvers = fmt === 'T10' ? 10 : fmt === 'ODI' ? 50 : fmt === 'T20' ? 20 : tourConfig.matchOvers;
                                            setTourConfig((prev) => ({ ...prev, matchFormat: fmt, matchOvers: defaultOvers }));
                                        }}
                                    >
                                        <option value="T20">T20 (20 Overs)</option>
                                        <option value="T10">T10 (10 Overs)</option>
                                        <option value="ODI">ODI (50 Overs)</option>
                                        <option value="CUSTOM">Custom Overs</option>
                                    </select>
                                </div>

                                <Input
                                    label="Overs per Innings"
                                    type="number"
                                    min="1"
                                    max="50"
                                    value={tourConfig.matchOvers}
                                    onChange={(e) => setTourConfig((prev) => ({ ...prev, matchOvers: e.target.value }))}
                                    required
                                />

                                <div className="input-group" style={{ marginBottom: '0.75rem' }}>
                                    <label className="auction-field-label">Ball Type</label>
                                    <select
                                        className="auction-results-select"
                                        value={tourConfig.ballType}
                                        onChange={(e) => setTourConfig((prev) => ({ ...prev, ballType: e.target.value }))}
                                    >
                                        <option value="TENNIS">Tennis Ball</option>
                                        <option value="LEATHER">Leather Ball</option>
                                    </select>
                                </div>

                                <Input
                                    label="Start Date (Optional)"
                                    type="date"
                                    value={tourConfig.startDate}
                                    onChange={(e) => setTourConfig((prev) => ({ ...prev, startDate: e.target.value }))}
                                />
                                <Input
                                    label="End Date (Optional)"
                                    type="date"
                                    value={tourConfig.endDate}
                                    onChange={(e) => setTourConfig((prev) => ({ ...prev, endDate: e.target.value }))}
                                />
                                <Input
                                    label="Ground / Venue (Optional)"
                                    value={tourConfig.groundName}
                                    onChange={(e) => setTourConfig((prev) => ({ ...prev, groundName: e.target.value }))}
                                    placeholder="Ground name"
                                />
                                <Input
                                    label="City / Location (Optional)"
                                    value={tourConfig.groundLocation}
                                    onChange={(e) => setTourConfig((prev) => ({ ...prev, groundLocation: e.target.value }))}
                                    placeholder="City"
                                />
                            </div>

                            {conversionError && (
                                <div className="auction-inline-alert error">{conversionError}</div>
                            )}

                            <Button
                                type="submit"
                                disabled={isConverting || oversizedTeams.length > 0}
                                style={{ width: '100%', marginTop: '0.35rem' }}
                            >
                                {isConverting
                                    ? 'Creating Tournament...'
                                    : auction.pendingConversion?.tournamentId
                                        ? 'Retry Tournament Creation'
                                        : 'Create Tournament & Open'}
                            </Button>
                        </form>
                    )}
                </Card>
            )}

            {/* Re-auction Confirmation Dialog */}
            <ConfirmDialog
                isOpen={reAuctionConfirmOpen}
                title="Re-auction Unsold Players"
                message={`Re-auction ${selectedUnsoldIds.size} selected unsold player(s)? All existing team purchases, squads, and remaining purses will be preserved.`}
                confirmLabel="Start Re-auction"
                onCancel={() => setReAuctionConfirmOpen(false)}
                onConfirm={() => {
                    setReAuctionConfirmOpen(false);
                    onReAuction(Array.from(selectedUnsoldIds));
                }}
            />

            {/* Final Decision Undo Confirmation Dialog */}
            <ConfirmDialog
                isOpen={undoConfirmOpen}
                title="Undo Final Decision"
                message={`Revert the final decision${lastHistoryEntry ? ` for ${lastHistoryEntry.name} (${lastHistoryEntry.status})` : ''} and return to the live auction? Team purses and squads will be restored accurately.`}
                confirmLabel="Return to Live Auction"
                onCancel={() => setUndoConfirmOpen(false)}
                onConfirm={() => {
                    setUndoConfirmOpen(false);
                    onUndoLastDecision?.();
                }}
            />
        </div>
    );
};
