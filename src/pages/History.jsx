import React, { useState, useEffect, useCallback } from 'react';
import { matchesDB, playersDB, teamsDB, tournamentsDB, groundsDB, getScopeEpoch } from '../utils/db';
import { playerParticipatedInMatch } from '../utils/playerStats';
import { fetchPublicMatchesByPlayerId, extractMatchParticipantIds } from '../utils/syncService';
import { EmptyState, ConfirmDialog } from '../components/Common';
import { useToast } from '../components/Feedback';

const normalizeArea = (value) => String(value || '').trim().toLocaleLowerCase();

const getMatchPlayerIds = (match) => {
    const ids = new Set();
    [match?.teamA, match?.teamB].forEach(team => {
        (team?.players || []).forEach(playerRef => {
            const id = typeof playerRef === 'string' ? playerRef : playerRef?.id;
            if (id) ids.add(id);
        });
    });
    (match?.innings || []).forEach(innings => {
        (innings?.battingStats || []).forEach(player => player?.id && ids.add(player.id));
        (innings?.bowlingStats || []).forEach(player => player?.id && ids.add(player.id));
    });
    return ids;
};

const formatDateLabel = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatOversLabel = (totalBalls = 0) => {
    const balls = Number(totalBalls) || 0;
    const completedOvers = Math.floor(balls / 6);
    const remainder = balls % 6;
    return `${completedOvers}.${remainder}`;
};

const abbreviateTeamName = (team) => {
    const raw = team?.name?.trim() || '';
    if (!raw) return 'TEAM';
    const normalized = raw.replace(/[^A-Za-z0-9 ]/g, ' ').trim();
    if (!normalized) return 'TEAM';
    const words = normalized.split(/\s+/).filter(Boolean);
    if (words.length === 1) {
        return words[0].slice(0, 3).toUpperCase();
    }
    const initialism = words.map(word => word[0]).join('');
    return initialism.slice(0, 3).toUpperCase();
};

const buildInningsMap = (match) => {
    const map = {};
    (match?.innings || []).forEach(innings => {
        if (innings?.battingTeamId) {
            map[innings.battingTeamId] = innings;
        }
    });
    return map;
};

const buildShareSummary = (match) => {
    const teams = `${match.teamA?.name || 'Team A'} vs ${match.teamB?.name || 'Team B'}`;
    const details = match.status === 'LIVE'
        ? 'Live scorecard'
        : ['SCHEDULED', 'UPCOMING'].includes(match.status)
            ? 'Upcoming match scorecard'
            : match.result || 'Match scorecard';
    return `${teams} · ${details}`;
};

const formatScoreValue = (innings) => {
    if (!innings) return '0/0';
    const runs = innings.totalRuns ?? 0;
    const maxWickets = innings.battingStats?.length ?? 10;
    const wickets = Math.min(Number(innings.totalWickets) || 0, maxWickets);
    return `${runs}/${wickets}`;
};

const humanizeStage = (stage) => {
    if (!stage) return '';
    const cleaned = stage.replace(/_/g, ' ').toLowerCase();
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};

const getMatchStatusNote = (match) => {
    if (!match) return null;
    if (match.status === 'COMPLETED') {
        return { text: match.result || 'Match completed', tone: 'completed' };
    }
    if (match.status === 'LIVE' && Array.isArray(match.innings) && match.innings.length >= 2) {
        const firstInnings = match.innings[0];
        const secondInnings = match.innings[1];
        const target = (Number(firstInnings?.totalRuns) || 0) + 1;
        const currentRuns = Number(secondInnings?.totalRuns) || 0;
        const runsNeeded = target - currentRuns;
        const totalMatchBalls = (Number(match.oversPerInnings) || 0) * 6;
        const ballsRemaining = Math.max(0, totalMatchBalls - (Number(secondInnings?.totalBalls) || 0));
        const chasingTeamName = secondInnings?.battingTeamId === match.teamA?.id
            ? match.teamA?.name
            : secondInnings?.battingTeamId === match.teamB?.id
                ? match.teamB?.name
                : null;
        if (totalMatchBalls > 0 && runsNeeded > 0 && ballsRemaining > 0 && chasingTeamName) {
            return {
                text: `${chasingTeamName} need ${runsNeeded} run${runsNeeded === 1 ? '' : 's'} from ${ballsRemaining} ball${ballsRemaining === 1 ? '' : 's'}`,
                tone: 'live'
            };
        }
        return null;
    }
    if (match.status === 'SCHEDULED' || match.status === 'UPCOMING') {
        const parts = [];
        if (match.time) parts.push(match.time);
        if (match.oversPerInnings) parts.push(`${match.oversPerInnings} overs`);
        if (match.ballType) parts.push(match.ballType);
        return parts.length > 0 ? { text: parts.join(' • '), tone: 'upcoming' } : null;
    }
    return null;
};

const buildShareLink = (match) => {
    if (typeof window === 'undefined' || !match?.id) return '';
    try {
        const url = new URL(window.location.origin + window.location.pathname);
        url.searchParams.set('matchId', match.id);
        url.hash = '';
        return url.toString();
    } catch (error) {
        console.warn("Failed to build share link:", error);
        return `${window.location.origin}${window.location.pathname}?matchId=${match.id}`;
    }
};

export const History = ({ onSelectMatch, user, userProfile, viewMode = 'area', targetPlayerId = null, onBack = null }) => {
    const [matches, setMatches] = useState([]);
    const [activeTab, setActiveTab] = useState('LIVE');
    const [areaCity, setAreaCity] = useState(userProfile?.city || '');
    const [loading, setLoading] = useState(true);
    const [shareLinkInfo, setShareLinkInfo] = useState({ matchId: null, link: '', copyFailed: false });
    const [matchIdPendingDelete, setMatchIdPendingDelete] = useState(null);
    const [isDeletingMatch, setIsDeletingMatch] = useState(false);
    const { showToast } = useToast();
    const [tournamentMap, setTournamentMap] = useState({});
    const [resolvedPlayerId, setResolvedPlayerId] = useState(null);

    const fetchMatches = useCallback(async () => {
        const fetchEpoch = getScopeEpoch();
        setLoading(true);
        try {
            const player = user ? await playersDB.resolveForUser(user, userProfile) : null;
            if (getScopeEpoch() !== fetchEpoch) return;
            const currentPlayerId = player?.id || userProfile?.linkedPlayerId || null;
            const effectivePlayedId = targetPlayerId || currentPlayerId;

            const [localMatches, cloudPlayerMatches, tournaments, grounds, localPlayers, localTeams] = await Promise.all([
                matchesDB.getAll(),
                viewMode === 'played' && effectivePlayedId ? fetchPublicMatchesByPlayerId(effectivePlayedId).catch(() => []) : Promise.resolve([]),
                tournamentsDB.getAll(), groundsDB.getAll(),
                playersDB.getAll().catch(() => []), teamsDB.getAll().catch(() => [])
            ]);
            const mergedMatchMap = new Map();
            (Array.isArray(cloudPlayerMatches) ? cloudPlayerMatches : []).forEach(m => {
                if (m?.id) mergedMatchMap.set(m.id, m);
            });
            (localMatches || []).forEach(m => {
                if (m?.id) mergedMatchMap.set(m.id, m);
            });
            const allMatches = Array.from(mergedMatchMap.values());
            if (getScopeEpoch() !== fetchEpoch) return;

            if (user?.uid) {
                const nameById = {};
                (localPlayers || []).forEach(p => {
                    const n = String(p?.fullName || p?.name || '').trim();
                    if (p?.id && n && !/^unknown(\s+player)?$/i.test(n)) nameById[p.id] = n;
                });
                const teamById = new Map((localTeams || []).map(t => [t.id, t]));
                const teamNeedsNames = (team) => (team?.players || []).some(ref => {
                    const id = typeof ref === 'string' ? ref : ref?.id || ref?.resolvedPlayer?.id;
                    const refName = typeof ref === 'object' ? String(ref?.fullName || ref?.name || '').trim() : '';
                    const hasRefName = Boolean(refName && !/^unknown(\s+player)?$/i.test(refName));
                    const hasMapName = Boolean(id && team?.playerNames?.[id] && !/^unknown(\s+player)?$/i.test(String(team.playerNames[id]).trim()));
                    return id && !hasRefName && !hasMapName && Boolean(nameById[id] || teamById.get(team?.id)?.playerNames?.[id]);
                });
                for (const m of allMatches || []) {
                    if (m?.ownerUid === user.uid && (teamNeedsNames(m.teamA) || teamNeedsNames(m.teamB))) {
                        await matchesDB.save({ ...m }).catch(() => { });
                    }
                }
            }
            const scheduledFixtures = (tournaments || []).flatMap(tournament =>
                (tournament.fixtures || [])
                    .filter(fixture => ['SCHEDULED', 'UPCOMING'].includes(fixture.status))
                    .filter(fixture => !allMatches.some(match => match.fixtureId === fixture.id))
                    .map(fixture => ({
                        id: fixture.id,
                        fixtureId: fixture.id,
                        tournamentId: tournament.id,
                        status: fixture.status,
                        stage: fixture.stage,
                        venue: fixture.venue || tournament.venue,
                        date: fixture.date || tournament.date,
                        teamA: (tournament.teams || []).find(team => team.id === fixture.team1Id) || { id: fixture.team1Id, name: 'Team TBD' },
                        teamB: (tournament.teams || []).find(team => team.id === fixture.team2Id) || { id: fixture.team2Id, name: 'Team TBD' }
                    }))
            );
            let visibleMatches = [...allMatches, ...scheduledFixtures]
                .filter(m => m.status === 'LIVE' || m.status === 'SCHEDULED' || m.status === 'UPCOMING' || m.status === 'COMPLETED')
                .sort((a, b) => new Date(b.date) - new Date(a.date));

            setResolvedPlayerId(effectivePlayedId);

            const isOwnedOrUnowned = (match) => !user?.uid || !match.ownerUid || match.ownerUid === user.uid;

            if (viewMode === 'played') {
                visibleMatches = visibleMatches.filter(match =>
                    match.status === 'COMPLETED' && (
                        targetPlayerId
                            ? (extractMatchParticipantIds(match).includes(targetPlayerId) || playerParticipatedInMatch(match, targetPlayerId))
                            : !user?.uid
                                ? !match.ownerUid
                                : Boolean(currentPlayerId && (extractMatchParticipantIds(match).includes(currentPlayerId) || playerParticipatedInMatch(match, currentPlayerId)))
                    )
                );
            } else if (viewMode === 'player') {
                visibleMatches = visibleMatches.filter(match =>
                    (user?.uid && match.ownerUid === user.uid) ||
                    (currentPlayerId && getMatchPlayerIds(match).has(currentPlayerId) && isOwnedOrUnowned(match))
                );
            } else if (user) {
                const playerCity = userProfile?.city || player?.city || player?.cityName || '';
                const area = normalizeArea(playerCity);
                setAreaCity(playerCity);
                if (area) {
                    const groundCities = new Map((grounds || []).map(ground => [normalizeArea(ground.name), normalizeArea(ground.city)]));
                    visibleMatches = visibleMatches.filter(match => {
                        if (!isOwnedOrUnowned(match)) return false;
                        const isUserMatch = match.ownerUid === user.uid ||
                            (currentPlayerId && getMatchPlayerIds(match).has(currentPlayerId));
                        if (isUserMatch) return true;
                        const venue = normalizeArea(match.venue || tournaments.find(tournament => tournament.id === match.tournamentId)?.venue);
                        if (!venue) return false;
                        const groundCity = groundCities.get(venue);
                        return groundCity ? groundCity === area : venue.includes(area);
                    });
                } else {
                    visibleMatches = visibleMatches.filter(match =>
                        match.ownerUid === user.uid ||
                        (currentPlayerId && getMatchPlayerIds(match).has(currentPlayerId) && isOwnedOrUnowned(match))
                    );
                }
            }

            setMatches(visibleMatches);
        } catch (error) {
            if (getScopeEpoch() !== fetchEpoch) return;
            console.error("Failed to fetch matches:", error);
            setMatches([]);
        } finally {
            if (getScopeEpoch() === fetchEpoch) {
                setLoading(false);
            }
        }
    }, [user, userProfile, viewMode, targetPlayerId]);

    useEffect(() => {
        fetchMatches();
    }, [fetchMatches]);

    useEffect(() => {
        let isMounted = true;
        tournamentsDB.getAll()
            .then(list => {
                if (!isMounted || !Array.isArray(list)) return;
                const map = {};
                list.forEach(tournament => {
                    if (tournament?.id) {
                        map[tournament.id] = tournament;
                    }
                });
                setTournamentMap(map);
            })
            .catch(() => { });

        return () => {
            isMounted = false;
        };
    }, []);

    const handleDeleteMatch = (e, matchId) => {
        e.preventDefault();
        e.stopPropagation();
        setMatchIdPendingDelete(matchId);
    };

    const confirmDeleteMatch = async () => {
        if (!matchIdPendingDelete) return;
        setIsDeletingMatch(true);
        try {
            await matchesDB.delete(matchIdPendingDelete);
            setMatchIdPendingDelete(null);
            await fetchMatches();
        } catch (error) {
            console.error("Failed to delete match:", error);
            showToast("Failed to delete the match. Please try again.", 'error');
        } finally {
            setIsDeletingMatch(false);
        }
    };

    const copyShareLinkToClipboard = useCallback(async (link, matchId = null) => {
        if (!link) return;
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
            try {
                await navigator.clipboard.writeText(link);
                setShareLinkInfo(prev => ({ matchId: matchId ?? prev.matchId, link, copyFailed: false }));
                showToast("Share link copied to clipboard.", 'success');
                return;
            } catch (err) {
                console.warn("Clipboard write failed", err);
            }
        }
        setShareLinkInfo(prev => ({ matchId: matchId ?? prev.matchId, link, copyFailed: true }));
    }, [showToast]);

    const handleShareMatch = useCallback(async (e, match) => {
        e.stopPropagation();
        const shareLink = buildShareLink(match);
        const summary = buildShareSummary(match);
        const shareText = `${summary}\n${shareLink}`;

        if (typeof navigator !== 'undefined') {
            if (navigator.share) {
                try {
                    await navigator.share({ title: 'Street Scorer Match', text: shareText, url: shareLink });
                    setShareLinkInfo({ matchId: match.id, link: shareLink, copyFailed: false });
                    return;
                } catch (err) {
                    if (err && err.name === 'AbortError') {
                        setShareLinkInfo({ matchId: match.id, link: shareLink, copyFailed: false });
                        return;
                    }
                    console.warn("Share aborted", err);
                }
            }

            if (navigator.clipboard) {
                try {
                    await navigator.clipboard.writeText(shareText);
                    showToast("Match scorecard link copied to clipboard.", 'success');
                    setShareLinkInfo({ matchId: match.id, link: shareLink, copyFailed: false });
                    return;
                } catch (err) {
                    console.warn("Clipboard write failed", err);
                }
            }
        }

        setShareLinkInfo({ matchId: match.id, link: shareLink, copyFailed: true });
    }, [showToast]);

    if (loading) {
        return <div style={{ textAlign: 'center', padding: '2rem' }}>Loading Match History...</div>;
    }

    const tabMatches = {
        LIVE: matches.filter(match => match.status === 'LIVE'),
        UPCOMING: matches.filter(match => match.status === 'SCHEDULED' || match.status === 'UPCOMING')
            .sort((a, b) => new Date(a.date) - new Date(b.date)),
        PAST: matches.filter(match => match.status === 'COMPLETED')
    };
    const visibleMatches = tabMatches[activeTab];
    const showPlayedOnly = viewMode === 'played';
    const showingPastMatches = showPlayedOnly || activeTab === 'PAST';

    return (
        <div className="history-screen" style={{ animation: 'fadeIn 0.6s ease-out' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '2rem' }}>
                {onBack && (
                    <button
                        type="button"
                        onClick={onBack}
                        aria-label="Back to player profile"
                        style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '50%',
                            border: '1px solid var(--glass-border, #E5E7EB)',
                            background: 'var(--card-bg, #FFFFFF)',
                            color: 'var(--text-primary, #111827)',
                            fontSize: '1.1rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                        }}
                    >
                        ←
                    </button>
                )}
                <h2 style={{
                    margin: 0,
                    fontSize: '2.2rem',
                    fontFamily: 'var(--neo-font-ui)',
                    fontWeight: 800,
                    background: 'linear-gradient(135deg, var(--text-primary, #111827) 0%, var(--primary, #16803D) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    letterSpacing: '-1px'
                }}>
                    {showPlayedOnly ? 'Recent Matches' : viewMode === 'player' ? 'My Matches' : 'Matches'}
                </h2>
            </div>
            {!showPlayedOnly && <div role="tablist" aria-label="Match categories" style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
                {[
                    ['LIVE', 'Live'],
                    ['UPCOMING', 'Upcoming'],
                    ['PAST', 'Past']
                ].map(([tab, label]) => (
                    <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab}
                        onClick={() => setActiveTab(tab)}
                        style={{
                            flex: 1,
                            padding: '9px 10px',
                            borderRadius: 12,
                            border: activeTab === tab ? '2px solid var(--selected-text, #15803D)' : '1px solid var(--glass-border, #E5E7EB)',
                            background: activeTab === tab ? 'var(--selected-bg, #EAFCE8)' : 'var(--card-bg, #FFFFFF)',
                            color: activeTab === tab ? 'var(--selected-text, #15803D)' : 'var(--text-primary, #111827)',
                            fontWeight: 700,
                            fontSize: '0.88rem',
                            whiteSpace: 'nowrap',
                            cursor: 'pointer'
                        }}
                    >
                        {label}
                    </button>
                ))}
            </div>}
            {(showPlayedOnly ? matches : visibleMatches).length === 0 ? (
                <EmptyState
                    title={showPlayedOnly ? 'No played matches found.' : `No ${activeTab.toLowerCase()} matches.`}
                    description={showPlayedOnly
                        ? 'Completed matches this player took part in will appear here.'
                        : viewMode === 'player'
                            ? 'Matches with this player on the team roster will appear here.'
                            : !areaCity && user
                                ? 'Add your city to your profile to see matches in your area.'
                                : activeTab === 'LIVE'
                                    ? 'Live matches in your area will appear here.'
                                    : activeTab === 'UPCOMING'
                                        ? 'Scheduled matches in your area will appear here.'
                                        : 'Completed matches in your area will appear here.'}
                />
            ) : (
            <div className="history-card-grid">
                {(showPlayedOnly ? matches : visibleMatches).map(match => {
                    const inningsLookup = buildInningsMap(match);
                    const teamAInnings = inningsLookup[match.teamA?.id];
                    const teamBInnings = inningsLookup[match.teamB?.id];
                    const tournament = match.tournamentId ? tournamentMap[match.tournamentId] : null;
                    const stageText = humanizeStage(match.stage);
                    const hasStage = Boolean(stageText);
                    const dateLabel = formatDateLabel(match.date);
                    const locationLabel = match.venue || tournament?.venue;
                    const title = tournament?.name
                        || `${match.teamA?.name || 'Team A'} vs ${match.teamB?.name || 'Team B'}`;
                    const canShareScorecard = activeTab !== 'UPCOMING'
                        || (!match.fixtureId || match.id !== match.fixtureId);
                    const canOpenCard = (viewMode === 'player' && activeTab === 'UPCOMING')
                        || !['SCHEDULED', 'UPCOMING'].includes(match.status);
                    const isStartedOrCompleted = match.status === 'LIVE' || match.status === 'COMPLETED';
                    const didPlay = Boolean(isStartedOrCompleted && resolvedPlayerId && playerParticipatedInMatch(match, resolvedPlayerId));
                    const didScore = Boolean(isStartedOrCompleted && (user?.uid ? match.ownerUid === user.uid : !match.ownerUid));
                    const participationRole = didPlay ? 'played' : didScore ? 'scored' : null;
                    const isUpcomingCard = (activeTab === 'UPCOMING' && !showPlayedOnly) || ['SCHEDULED', 'UPCOMING'].includes(match.status);
                    const statusNote = getMatchStatusNote(match);
                    const statusClass = String(match.status || '').toLowerCase();
                    return (
                        <div
                            key={match.id}
                            className="history-card"
                            onClick={() => canOpenCard && onSelectMatch(match)}
                            role={canOpenCard ? 'button' : undefined}
                            tabIndex={canOpenCard ? 0 : -1}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    if (canOpenCard) onSelectMatch(match);
                                }
                            }}
                        >
                            <div className="history-card-header">
                                <div className="history-card-title-group">
                                    <div className="history-card-title">{title}</div>
                                </div>
                                <div className="history-card-header-actions">
                                    <div className="history-card-badges">
                                        {participationRole && (
                                            <span className={`history-card-role-badge ${participationRole}`}>
                                                {participationRole === 'played' ? 'Played' : 'Scored'}
                                            </span>
                                        )}
                                        <span className={`history-card-status-pill status-${statusClass}`}>
                                            {match.status === 'LIVE' && <span className="status-live-dot" aria-hidden="true" />}
                                            {match.status}
                                        </span>
                                    </div>
                                    {activeTab !== 'UPCOMING' && <button
                                        type="button"
                                        className="history-card-delete"
                                        onClick={(e) => handleDeleteMatch(e, match.id)}
                                        title="Delete match"
                                        aria-label={`Delete match ${title}`}
                                    >
                                        <svg viewBox="0 0 24 24">
                                            <path d="M3 6h18" />
                                            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                                            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                                            <path d="M10 11l4 4m0-4l-4 4" />
                                        </svg>
                                    </button>}
                                </div>
                            </div>
                            {(dateLabel || locationLabel || hasStage || (!isUpcomingCard && match.oversPerInnings)) && (
                                <div className="history-card-meta">
                                    {dateLabel && (
                                        <span className="history-card-meta-item">
                                            <svg viewBox="0 0 24 24">
                                                <path d="M3 8h18M7 4v4M17 4v4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
                                                <rect x="3" y="6" width="18" height="14" rx="2" ry="2" />
                                            </svg>
                                            {dateLabel}
                                        </span>
                                    )}
                                    {locationLabel && (
                                        <span className="history-card-meta-item">
                                            <svg viewBox="0 0 24 24">
                                                <path d="M12 2C8.1 2 6 5 6 8.2c0 4.9 6 12.2 6 12.2s6-7.3 6-12.2C18 5 15.9 2 12 2z" />
                                                <circle cx="12" cy="8.2" r="2.2" />
                                            </svg>
                                            {locationLabel}
                                        </span>
                                    )}
                                    {hasStage && (
                                        <span className="history-card-meta-item history-card-meta-stage">
                                            {stageText}
                                        </span>
                                    )}
                                    {!hasStage && !isUpcomingCard && match.oversPerInnings && (
                                        <span className="history-card-meta-item history-card-meta-stage">
                                            {match.oversPerInnings} Overs
                                        </span>
                                    )}
                                </div>
                            )}
                            <div className="history-card-scoreboard-rows">
                                <div className="scoreboard-team-row">
                                    <div className="scoreboard-team-info">
                                        <span className="team-abbr-badge team-a-badge">{abbreviateTeamName(match.teamA)}</span>
                                        <span className="team-row-name">{match.teamA?.name || 'Team A'}</span>
                                    </div>
                                    <div className="scoreboard-team-score">
                                        <span className="team-row-runs">{isUpcomingCard ? '—' : formatScoreValue(teamAInnings)}</span>
                                        {!isUpcomingCard && teamAInnings && (
                                            <span className="team-row-overs">({formatOversLabel(teamAInnings.totalBalls)})</span>
                                        )}
                                    </div>
                                </div>
                                <div className="scoreboard-row-divider" />
                                <div className="scoreboard-team-row">
                                    <div className="scoreboard-team-info">
                                        <span className="team-abbr-badge team-b-badge">{abbreviateTeamName(match.teamB)}</span>
                                        <span className="team-row-name">{match.teamB?.name || 'Team B'}</span>
                                    </div>
                                    <div className="scoreboard-team-score">
                                        <span className="team-row-runs">{isUpcomingCard ? '—' : formatScoreValue(teamBInnings)}</span>
                                        {!isUpcomingCard && teamBInnings && (
                                            <span className="team-row-overs">({formatOversLabel(teamBInnings.totalBalls)})</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                            {statusNote && (
                                <div className={`history-card-status-note tone-${statusNote.tone}`}>
                                    {statusNote.text}
                                </div>
                            )}
                            <div className="history-card-actions">
                                {viewMode === 'player' && activeTab === 'UPCOMING' ? <button
                                    type="button"
                                    className="btn-primary history-card-button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectMatch(match);
                                    }}
                                >Match Details</button> : activeTab === 'UPCOMING' ? <button
                                    type="button"
                                    className="btn-primary history-card-button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectMatch(match);
                                    }}
                                >View Scorecard</button> : <button
                                    type="button"
                                    className="btn-primary history-card-button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectMatch(match);
                                    }}
                                >
                                    {viewMode === 'player' || showPlayedOnly || activeTab === 'PAST' ? 'View Scorecard' : 'Open Live Match'}
                                </button>}
                                {canShareScorecard && <button
                                    type="button"
                                    className="history-card-share"
                                    onClick={(e) => handleShareMatch(e, match)}
                                    title="Share scorecard link"
                                    aria-label={`Share scorecard link for ${match.teamA?.name || 'Team A'} vs ${match.teamB?.name || 'Team B'}`}
                                >
                                    <svg viewBox="0 0 24 24">
                                        <circle cx="18" cy="5" r="3" />
                                        <circle cx="6" cy="12" r="3" />
                                        <circle cx="18" cy="19" r="3" />
                                        <path d="m8.7 10.5 6.6-3.9M8.7 13.5l6.6 3.9" />
                                    </svg>
                                </button>}
                            </div>
                            {shareLinkInfo.matchId === match.id && shareLinkInfo.link && (
                                <div
                                    className="history-card-share-link"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <input
                                        type="text"
                                        readOnly
                                        value={shareLinkInfo.link}
                                        aria-label="Match share link"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            e.target.select();
                                        }}
                                        onFocus={(e) => e.target.select()}
                                        style={{
                                            flex: '1 1 160px',
                                            minWidth: 0,
                                            padding: '6px 8px',
                                            borderRadius: '8px',
                                            border: '1px solid var(--glass-border)',
                                            background: 'var(--light)',
                                            color: 'var(--text-primary)',
                                            fontSize: '0.75rem'
                                        }}
                                    />
                                    <button
                                        type="button"
                                        className="history-card-copy-link"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            copyShareLinkToClipboard(shareLinkInfo.link, match.id);
                                        }}
                                    >
                                        Copy link
                                    </button>
                                    {shareLinkInfo.copyFailed && (
                                        <span style={{ width: '100%', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                            Clipboard unavailable. Select and copy the link above.
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            )}

            <ConfirmDialog
                isOpen={Boolean(matchIdPendingDelete)}
                title="Delete Match"
                message="Are you sure you want to permanently delete this match and its scorecard?"
                confirmLabel="Delete Match"
                variant="destructive"
                isProcessing={isDeletingMatch}
                onCancel={() => setMatchIdPendingDelete(null)}
                onConfirm={confirmDeleteMatch}
            />
        </div>
    );
};
