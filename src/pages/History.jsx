import React, { useState, useEffect, useCallback } from 'react';
import { matchesDB, playersDB, tournamentsDB, getScopeEpoch } from '../utils/db';
import { EmptyState } from '../components/Common';

const normalizeArea = (value) => String(value || '').trim().toLocaleLowerCase();

const getMatchPlayerIds = (match) => {
    const ids = new Set();

    [match?.teamA, match?.teamB].forEach(team => {
        (team?.players || []).forEach(playerRef => {
            const playerId = typeof playerRef === 'string' ? playerRef : playerRef?.id;
            if (playerId) ids.add(playerId);
        });
    });

    (match?.innings || []).forEach(innings => {
        (innings?.battingStats || []).forEach(player => player?.id && ids.add(player.id));
        (innings?.bowlingStats || []).forEach(player => player?.id && ids.add(player.id));
    });

    return ids;
};

const playerParticipatedInMatch = (match, playerId) => (match.innings || []).some(innings => {
    const batted = (innings.battingStats || []).some(stat =>
        stat.id === playerId && (Number(stat.balls) > 0 || stat.dismissed)
    );
    const bowled = (innings.bowlingStats || []).some(stat =>
        stat.id === playerId && (Number(stat.overs) > 0 || Number(stat.totalBalls) > 0 || Number(stat.wickets) > 0)
    );
    const fielded = (innings.balls || []).some(ball =>
        ball.strikerId === playerId || ball.bowlerId === playerId ||
        ball.fielderId === playerId || ball.assistId === playerId
    );
    return batted || bowled || fielded;
});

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

export const History = ({ onSelectMatch, user, userProfile, viewMode = 'area' }) => {
    const [matches, setMatches] = useState([]);
    const [activeTab, setActiveTab] = useState('LIVE');
    const [areaCity, setAreaCity] = useState(userProfile?.city || '');
    const [loading, setLoading] = useState(true);
    const [shareLinkInfo, setShareLinkInfo] = useState({ matchId: null, link: '' });
    const [tournamentMap, setTournamentMap] = useState({});
    const [expandedLineupMatchId, setExpandedLineupMatchId] = useState(null);
    const [playerNameById, setPlayerNameById] = useState({});

    const fetchMatches = useCallback(async () => {
        const fetchEpoch = getScopeEpoch();
        setLoading(true);
        try {
            const [allMatches, tournaments, allPlayers] = await Promise.all([
                matchesDB.getAll(), tournamentsDB.getAll(), playersDB.getAll()
            ]);
            if (getScopeEpoch() !== fetchEpoch) return;

            setPlayerNameById(Object.fromEntries((allPlayers || []).map(player => [player.id, player.name])));
            const scheduledFixtures = (tournaments || []).flatMap(tournament =>
                (tournament.fixtures || [])
                    .filter(fixture => ['SCHEDULED', 'UPCOMING'].includes(fixture.status))
                    .filter(fixture => !(allMatches || []).some(match => match.fixtureId === fixture.id || match.id === fixture.matchId))
                    .map(fixture => ({
                        id: fixture.id,
                        fixtureId: fixture.id,
                        tournamentId: tournament.id,
                        ownerUid: tournament.ownerUid || null,
                        status: fixture.status,
                        stage: fixture.stage,
                        venue: fixture.venue || tournament.groundName || tournament.groundLocation || tournament.venue,
                        date: fixture.date || tournament.startDate || tournament.date,
                        teamA: (tournament.teams || []).find(team => team.id === fixture.team1Id) || { id: fixture.team1Id, name: 'Team TBD' },
                        teamB: (tournament.teams || []).find(team => team.id === fixture.team2Id) || { id: fixture.team2Id, name: 'Team TBD' }
                    }))
            );

            let visibleMatches = [...(allMatches || []), ...scheduledFixtures]
                .filter(m => ['LIVE', 'SCHEDULED', 'UPCOMING', 'COMPLETED'].includes(m?.status))
                .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

            const player = user ? await playersDB.resolveForUser(user, userProfile) : null;
            if (getScopeEpoch() !== fetchEpoch) return;

            const isOwnedOrUnowned = (match) => !user?.uid || !match.ownerUid || match.ownerUid === user.uid;

            if (viewMode === 'played') {
                visibleMatches = visibleMatches.filter(match =>
                    match.status === 'COMPLETED' && (
                        (user?.uid && match.ownerUid === user.uid) ||
                        (player?.id && playerParticipatedInMatch(match, player.id) && isOwnedOrUnowned(match))
                    )
                );
            } else if (viewMode === 'player') {
                visibleMatches = visibleMatches.filter(match =>
                    (user?.uid && match.ownerUid === user.uid) ||
                    (player?.id && getMatchPlayerIds(match).has(player.id) && isOwnedOrUnowned(match))
                );
            } else if (user) {
                const playerCity = userProfile?.city || player?.city || player?.cityName || '';
                const area = normalizeArea(playerCity);
                setAreaCity(playerCity);
                if (area) {
                    visibleMatches = visibleMatches.filter(match => {
                        if (!isOwnedOrUnowned(match)) return false;
                        const tourVenue = tournaments.find(tournament => tournament.id === match.tournamentId)?.venue;
                        const venue = normalizeArea(match.venue || tourVenue);
                        return Boolean(venue && venue.includes(area));
                    });
                } else {
                    visibleMatches = visibleMatches.filter(match =>
                        match.ownerUid === user.uid ||
                        (player?.id && getMatchPlayerIds(match).has(player.id) && isOwnedOrUnowned(match))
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
    }, [user, userProfile, viewMode]);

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

    const handleDeleteMatch = async (e, matchId) => {
        e.stopPropagation();
        if (window.confirm("Are you sure you want to permanently delete this match and its scorecard?")) {
            try {
                await matchesDB.delete(matchId);
                await fetchMatches();
            } catch (error) {
                console.error("Failed to delete match:", error);
                alert("Failed to delete the match. Please try again.");
            }
        }
    };

    const copyShareLinkToClipboard = useCallback(async (link) => {
        if (!link) return;
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
            try {
                await navigator.clipboard.writeText(link);
                window.alert("Share link copied to clipboard.");
                return;
            } catch (err) {
                console.warn("Clipboard write failed", err);
            }
        }
        window.prompt("Copy match link", link);
    }, []);

    const handleShareMatch = useCallback(async (e, match) => {
        e.stopPropagation();
        const shareLink = buildShareLink(match);
        const summary = buildShareSummary(match);
        const shareText = `${summary}\n${shareLink}`;

        if (typeof navigator !== 'undefined') {
            if (navigator.share) {
                try {
                    await navigator.share({ title: 'Match Result', text: shareText, url: shareLink });
                    setShareLinkInfo({ matchId: match.id, link: shareLink });
                    return;
                } catch (err) {
                    if (err && err.name === 'AbortError') {
                        setShareLinkInfo({ matchId: match.id, link: shareLink });
                        return;
                    }
                    console.warn("Share aborted", err);
                }
            }

            if (navigator.clipboard) {
                try {
                    await navigator.clipboard.writeText(shareText);
                    window.alert("Match result + link copied to clipboard.");
                    setShareLinkInfo({ matchId: match.id, link: shareLink });
                    return;
                } catch (err) {
                    console.warn("Clipboard write failed", err);
                }
            }
        }

        window.prompt("Copy match link", shareLink);
        setShareLinkInfo({ matchId: match.id, link: shareLink });
    }, []);

    if (loading) {
        return <div style={{ textAlign: 'center', padding: '2rem' }}>Loading Match History...</div>;
    }

    const tabMatches = {
        LIVE: matches.filter(match => match.status === 'LIVE'),
        UPCOMING: matches.filter(match => match.status === 'SCHEDULED' || match.status === 'UPCOMING')
            .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0)),
        PAST: matches.filter(match => match.status === 'COMPLETED')
    };
    const visibleMatches = tabMatches[activeTab];
    const showPlayedOnly = viewMode === 'played';
    const showingPastMatches = showPlayedOnly || activeTab === 'PAST';

    return (
        <div className="history-screen" style={{ animation: 'fadeIn 0.6s ease-out' }}>
            <h2 style={{
                marginBottom: '2rem',
                fontSize: '2.2rem',
                fontFamily: 'var(--neo-font-ui)',
                fontWeight: 800,
                background: 'linear-gradient(135deg, #0f1113 0%, #0d9488 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                letterSpacing: '-1px'
            }}>
                {showPlayedOnly ? 'Recent Matches' : viewMode === 'player' ? 'My Matches' : 'Matches'}
            </h2>
            {!showPlayedOnly && (
                <div role="tablist" aria-label="Match categories" style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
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
                                padding: '11px 12px',
                                borderRadius: 12,
                                border: activeTab === tab ? '2px solid var(--secondary, #00c853)' : '1px solid var(--border, #d1d5db)',
                                background: activeTab === tab ? 'rgba(0, 200, 83, 0.12)' : 'var(--surface, white)',
                                color: 'var(--text, #111827)',
                                fontWeight: 700,
                                cursor: 'pointer'
                            }}
                        >
                            {label} ({tabMatches[tab].length})
                        </button>
                    ))}
                </div>
            )}
            {(showPlayedOnly ? matches : visibleMatches).length === 0 ? (
                <EmptyState
                    icon="🏏"
                    title={showPlayedOnly ? 'No played matches found.' : `No ${activeTab.toLowerCase()} matches.`}
                    description={showPlayedOnly
                        ? 'Completed matches you scored or played in will appear here.'
                        : viewMode === 'player'
                            ? 'Matches you scored or played in will appear here.'
                            : !areaCity && user
                                ? 'Add your city to filter by area, or view your scored/played matches.'
                                : activeTab === 'LIVE'
                                    ? 'Live matches will appear here.'
                                    : activeTab === 'UPCOMING'
                                        ? 'Scheduled matches will appear here.'
                                        : 'Completed matches will appear here.'}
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
                    const teamRoster = team => (team?.players || []).map(playerRef => {
                        if (typeof playerRef === 'string') return playerNameById[playerRef] || playerRef;
                        return playerRef?.name || playerNameById[playerRef?.id] || '';
                    }).filter(Boolean);
                    const lineupExpanded = expandedLineupMatchId === match.id;
                    return (
                        <div
                            key={match.id}
                            className="history-card"
                            onClick={() => match.status !== 'SCHEDULED' && match.status !== 'UPCOMING' && onSelectMatch(match)}
                            role={activeTab === 'UPCOMING' ? undefined : 'button'}
                            tabIndex={match.status === 'SCHEDULED' || match.status === 'UPCOMING' ? -1 : 0}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    if (match.status !== 'SCHEDULED' && match.status !== 'UPCOMING') onSelectMatch(match);
                                }
                            }}
                        >
                            <div className="history-card-header">
                                <div>
                                    <div className="history-card-title">{title}</div>
                                    {hasStage && <div className="history-card-subtitle">{stageText}</div>}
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
                                    </div>
                                </div>
                                <div className="history-card-header-actions">
                                    <span className="history-card-status-pill">{match.status}</span>
                                    {activeTab !== 'UPCOMING' && <button
                                        type="button"
                                        className="history-card-delete"
                                        onClick={(e) => handleDeleteMatch(e, match.id)}
                                        title="Delete match"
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
                            <div className="history-card-scoreboard">
                                <div className="team-block">
                                    <div className="team-icon team-a">{abbreviateTeamName(match.teamA)}</div>
                                    <div className="score-value">{activeTab === 'UPCOMING' && !showPlayedOnly ? '—' : formatScoreValue(teamAInnings)}</div>
                                    <div className="score-overs">{formatOversLabel(teamAInnings?.totalBalls)}</div>
                                </div>
                                <div className="history-card-vs">VS</div>
                                <div className="team-block">
                                    <div className="team-icon team-b">{abbreviateTeamName(match.teamB)}</div>
                                    <div className="score-value">{activeTab === 'UPCOMING' && !showPlayedOnly ? '—' : formatScoreValue(teamBInnings)}</div>
                                    <div className="score-overs">{formatOversLabel(teamBInnings?.totalBalls)}</div>
                                </div>
                            </div>
                            {showingPastMatches && (
                                <div className="history-card-result">
                                    {match.result || 'Match completed'}
                                </div>
                            )}
                            <div className="history-card-actions">
                                {viewMode === 'player' && activeTab === 'UPCOMING' ? (
                                    <button
                                        type="button"
                                        className="btn-primary history-card-button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setExpandedLineupMatchId(lineupExpanded ? null : match.id);
                                        }}
                                    >
                                        {lineupExpanded ? 'Hide Playing 11' : 'Playing 11'}
                                    </button>
                                ) : activeTab === 'UPCOMING' ? (
                                    <button
                                        type="button"
                                        className="btn-primary history-card-button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onSelectMatch(match);
                                        }}
                                    >
                                        View Scorecard
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        className="btn-primary history-card-button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onSelectMatch(match);
                                        }}
                                    >
                                        {viewMode === 'player' || showPlayedOnly || activeTab === 'PAST' ? 'View Scorecard' : 'Open Live Match'}
                                    </button>
                                )}
                                {canShareScorecard && (
                                    <button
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
                                    </button>
                                )}
                            </div>
                            {viewMode === 'player' && activeTab === 'UPCOMING' && lineupExpanded && (
                                <div className="history-card-lineups">
                                    {[match.teamA, match.teamB].map(team => (
                                        <div key={team?.id || team?.name}>
                                            <strong>{team?.name || 'Team'}</strong>
                                            {teamRoster(team).length > 0 ? (
                                                <ol>{teamRoster(team).map((name, index) => <li key={`${team?.id || team?.name}-${index}`}>{name}</li>)}</ol>
                                            ) : <p>Playing 11 has not been added yet.</p>}
                                        </div>
                                    ))}
                                </div>
                            )}
                            {shareLinkInfo.matchId === match.id && shareLinkInfo.link && (
                                <div
                                    className="history-card-share-link"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <a
                                        href={shareLinkInfo.link}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        Share link
                                    </a>
                                    <button
                                        type="button"
                                        className="history-card-copy-link"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            copyShareLinkToClipboard(shareLinkInfo.link);
                                        }}
                                    >
                                        Copy link
                                    </button>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            )}
        </div>
    );
};
