import React, { useState, useEffect, useCallback } from 'react';
import { matchesDB, playersDB, tournamentsDB } from '../utils/db';
import { EmptyState } from '../components/Common';

const normalizePhone = (value) => value?.replace(/\D/g, '').slice(-10) || '';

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
    const result = match.result || 'Match completed';
    return `${teams} — ${result}`;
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

export const History = ({ onSelectMatch, user, userProfile }) => {
    const [matches, setMatches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filterState, setFilterState] = useState('loading');
    const [shareLinkInfo, setShareLinkInfo] = useState({ matchId: null, link: '' });
    const [tournamentMap, setTournamentMap] = useState({});

    const fetchMatches = useCallback(async () => {
        setLoading(true);
        try {
            const allMatches = await matchesDB.getAll();
            let completedMatches = allMatches
                .filter(m => m.status === 'COMPLETED')
                .sort((a, b) => new Date(b.date) - new Date(a.date));

            if (user) {
                const player = await playersDB.resolveForUser(user, userProfile);
                completedMatches = completedMatches.filter(match =>
                    match.ownerUid === user.uid ||
                    (player?.id && getMatchPlayerIds(match).has(player.id) && (!match.ownerUid || match.ownerUid === user.uid))
                );

                if (completedMatches.length === 0 && !player?.id) {
                    const normalizedMobile = normalizePhone(userProfile?.mobileNumber);
                    setMatches([]);
                    setFilterState(!userProfile?.linkedPlayerId && !normalizedMobile ? 'missing-mobile' : 'player-not-found');
                    return;
                }
            }

            setMatches(completedMatches);
            setFilterState('ready');
        } catch (error) {
            console.error("Failed to fetch matches:", error);
            setMatches([]);
            setFilterState('ready');
        } finally {
            setLoading(false);
        }
    }, [user, userProfile]);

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

    if (filterState === 'missing-mobile') {
        return (
            <EmptyState
                icon="History"
                title="Add your mobile number first."
                description="Update your profile details with the same mobile number used for your player entry to see only your played matches."
            />
        );
    }

    if (filterState === 'player-not-found') {
        return (
            <EmptyState
                icon="History"
                title="No player profile matched this mobile number."
                description="Use the same mobile number in your profile that was used while adding you to a team."
            />
        );
    }

    if (matches.length === 0) {
        return (
            <EmptyState
                icon="History"
                title={user ? "No played matches found yet." : "No completed matches yet."}
                description={user ? "Completed matches you scored or played in will appear here." : "Once you finish a match, it will appear here."}
            />
        );
    }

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
                {user ? 'My Match History' : 'Match History'}
            </h2>
            <div className="history-card-grid">
                {matches.map(match => {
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
                    return (
                        <div
                            key={match.id}
                            className="history-card"
                            onClick={() => onSelectMatch(match)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onSelectMatch(match);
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
                                    <button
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
                                    </button>
                                </div>
                            </div>
                            <div className="history-card-result">
                                {match.result || 'Match completed'}
                            </div>
                            <div className="history-card-scoreboard">
                                <div className="team-block">
                                    <div className="team-icon team-a">{abbreviateTeamName(match.teamA)}</div>
                                    <div className="score-value">{formatScoreValue(teamAInnings)}</div>
                                    <div className="score-overs">{formatOversLabel(teamAInnings?.totalBalls)}</div>
                                </div>
                                <div className="history-card-vs">VS</div>
                                <div className="team-block">
                                    <div className="team-icon team-b">{abbreviateTeamName(match.teamB)}</div>
                                    <div className="score-value">{formatScoreValue(teamBInnings)}</div>
                                    <div className="score-overs">{formatOversLabel(teamBInnings?.totalBalls)}</div>
                                </div>
                            </div>
                            <div className="history-card-result">
                                {match.result || 'Match completed'}
                            </div>
                            <div className="history-card-actions">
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
                                <button
                                    type="button"
                                    className="history-card-share"
                                    onClick={(e) => handleShareMatch(e, match)}
                                    title="Share match result"
                                >
                                    <svg viewBox="0 0 24 24">
                                        <circle cx="18" cy="5" r="3" />
                                        <circle cx="6" cy="12" r="3" />
                                        <circle cx="18" cy="19" r="3" />
                                        <path d="m8.7 10.5 6.6-3.9M8.7 13.5l6.6 3.9" />
                                    </svg>
                                </button>
                            </div>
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
        </div>
    );
};
