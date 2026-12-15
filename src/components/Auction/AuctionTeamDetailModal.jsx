import React, { useMemo } from 'react';
import { computeCareerStatsFromMatches } from '../../utils/playerStats';
import { useBackHandler } from '../../utils/backNavigation';
import { Card, TeamAvatar } from '../Common';
import './AuctionTeamDetailModal.css';

const ROLE_LABELS = {
    C: 'Captain',
    VC: 'Vice-Captain',
    WK: 'Wicketkeeper',
    XI: 'Playing XI',
    RES: 'Reserve'
};

export const AuctionTeamDetailModal = ({
    team,
    auction,
    allMatches = [],
    isLeading = false,
    onClose
}) => {
    useBackHandler(Boolean(team), () => {
        onClose?.();
        return true;
    });

    const auctionPlayersById = useMemo(() => {
        const map = new Map();
        (auction?.players || []).forEach((p) => {
            if (p?.id) map.set(p.id, p);
        });
        return map;
    }, [auction?.players]);

    const getPlayerCareer = (playerMeta) => {
        if (!playerMeta?.id) return { matches: 0, runs: 0, wickets: 0 };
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
        const bat = playerMeta.stats?.batting;
        const bowl = playerMeta.stats?.bowling;
        return {
            matches: playerMeta.stats?.matches ?? Math.max(bat?.innings || 0, bowl?.innings || 0),
            runs: bat?.runs || 0,
            wickets: bowl?.wickets || 0
        };
    };

    if (!team) return null;

    const boughtPlayers = Array.isArray(team.players) ? team.players : [];
    const totalSpent = boughtPlayers.reduce((sum, p) => sum + (Number(p?.price) || 0), 0);
    const startingPurse = Number(team.initialPurse ?? auction?.config?.startingBudget) || (Number(team.purse) + totalSpent) || 1;
    const pursePct = Math.max(0, Math.min(100, Math.round((Number(team.purse) / startingPurse) * 100)));

    return (
        <div className="auction-team-detail-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${team.name} Squad`}>
            <div className="auction-team-detail-sheet" onClick={(e) => e.stopPropagation()}>
                <Card className="auction-team-detail-card">
                    <div className="auction-team-detail-topbar">
                        <button type="button" className="auction-team-detail-back" onClick={onClose}>
                            ← Back to Teams
                        </button>
                        <button type="button" className="auction-team-detail-close" onClick={onClose} aria-label="Close team details">
                            ×
                        </button>
                    </div>

                    <div className="auction-team-detail-hero">
                        <TeamAvatar
                            name={team.name}
                            logoUrl={team.logoUrl}
                            color={team.color}
                            size="54px"
                            fontSize="1.25rem"
                        />
                        <div className="auction-team-detail-hero-info">
                            <div className="auction-owner-name-row">
                                <h3 className="auction-team-detail-name">{team.name}</h3>
                                {isLeading && <span className="auction-leading-tag">LEADING</span>}
                            </div>
                            <div className="auction-team-card-meta">
                                {boughtPlayers.length} {boughtPlayers.length === 1 ? 'Player' : 'Players'} Acquired
                            </div>
                        </div>
                    </div>

                    <div className="auction-team-detail-metrics">
                        <div className="auction-owner-metric">
                            <span className="auction-owner-metric-lbl">Purse Left</span>
                            <strong className="auction-owner-metric-val purse">₹{team.purse}</strong>
                        </div>
                        <div className="auction-owner-metric">
                            <span className="auction-owner-metric-lbl">Total Spent</span>
                            <strong className="auction-owner-metric-val">₹{totalSpent}</strong>
                        </div>
                        <div className="auction-owner-metric">
                            <span className="auction-owner-metric-lbl">Budget</span>
                            <strong className="auction-owner-metric-val">₹{startingPurse}</strong>
                        </div>
                    </div>

                    <div className="auction-progress-bar-track" aria-hidden="true">
                        <div className="auction-progress-bar-fill" style={{ width: `${pursePct}%` }} />
                    </div>

                    {team.squadNotes && String(team.squadNotes).trim() && (
                        <div className="auction-team-detail-notes">
                            <div className="auction-team-detail-notes-lbl">Team Strategy Notes</div>
                            <p className="auction-team-detail-notes-text">{team.squadNotes}</p>
                        </div>
                    )}

                    <div className="auction-team-detail-section-head">
                        <h4>Team Players ({boughtPlayers.length})</h4>
                    </div>

                    {boughtPlayers.length === 0 ? (
                        <div className="auction-rooms-empty">
                            No players acquired by {team.name} yet.
                        </div>
                    ) : (
                        <div className="auction-team-detail-players">
                            {boughtPlayers.map((entry, idx) => {
                                const meta = auctionPlayersById.get(entry.id) || entry;
                                const career = getPlayerCareer(meta);
                                const roleCode = team.squadRoles?.[entry.id] || '';
                                const roleLabel = ROLE_LABELS[roleCode] || roleCode;
                                const avatarUrl = meta.profilePhotoUrl || meta.photoUrl || meta.avatarUrl || null;
                                const subParts = [
                                    meta.username ? `@${meta.username}` : meta.isRegistered === false ? 'Guest Player' : 'Registered Player',
                                    meta.village || meta.city || null
                                ].filter(Boolean);

                                return (
                                    <div key={entry.id || idx} className="auction-team-detail-player-row">
                                        <div className="auction-team-detail-player-left">
                                            <span className="auction-squad-index">#{idx + 1}</span>
                                            <TeamAvatar
                                                name={entry.name || meta.name}
                                                logoUrl={avatarUrl}
                                                size="40px"
                                                fontSize="0.95rem"
                                            />
                                            <div className="auction-team-detail-player-meta">
                                                <div className="auction-team-detail-player-name-row">
                                                    <span className="auction-player-name">{entry.name || meta.name}</span>
                                                    {roleLabel && (
                                                        <span className="auction-role-chip">{roleLabel}</span>
                                                    )}
                                                </div>
                                                <div className="auction-player-sub">
                                                    {subParts.join(' • ')}
                                                </div>
                                                <div className="auction-player-stats">
                                                    <span>{career.matches} M</span>
                                                    <span>•</span>
                                                    <span>{career.runs} Runs</span>
                                                    <span>•</span>
                                                    <span>{career.wickets} Wkts</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="auction-team-detail-price-col">
                                            <span className="auction-viewer-price sold">₹{entry.price}</span>
                                            {meta.basePrice !== undefined && (
                                                <span className="auction-team-detail-base">Base ₹{meta.basePrice}</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Card>
            </div>
        </div>
    );
};
