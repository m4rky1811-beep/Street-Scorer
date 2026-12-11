import React, { useState, useEffect } from 'react';
import { playersDB, matchesDB, teamsDB } from '../utils/db';
import { fetchPublicPlayersByIds, fetchPublicMatchesByPlayerId } from '../utils/syncService';
import { computeCareerStatsFromMatches } from '../utils/playerStats';
import { Button, EmptyState } from '../components/Common';

const defaultStats = {
    batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
    bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
};

const formatDateLabel = (value) => {
    if (!value) return 'Unknown Date';
    return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

const getTeamPlayerIds = (team) =>
    (team?.players || [])
        .map(player => (typeof player === 'string' ? player : player?.id))
        .filter(Boolean);

const includesPlayer = (team, playerId) => {
    if (!team || !playerId) return false;
    return getTeamPlayerIds(team).includes(playerId);
};

const findPlayerStatsInMatch = (match, playerId) => {
    for (const inn of match.innings || []) {
        const batting = (inn.battingStats || []).find(entry => entry.id === playerId);
        const bowling = (inn.bowlingStats || []).find(entry => entry.id === playerId);
        if (batting || bowling) {
            return { innings: inn, batting, bowling };
        }
    }
    return { innings: null, batting: null, bowling: null };
};

const buildRecentMatchCard = (match, playerId) => {
    const { batting, bowling } = findPlayerStatsInMatch(match, playerId);
    const primaryScore = batting
        ? `${batting.runs}${batting.dismissed ? '' : '*'}`.trim()
        : bowling
            ? `${bowling.wickets} wkts`
            : 'Played';
    const secondaryScore = batting && bowling ? `${bowling.wickets} wkts` : null;
    const playerSide = includesPlayer(match.teamA, playerId) ? match.teamA : includesPlayer(match.teamB, playerId) ? match.teamB : null;
    const opponentSide = playerSide === match.teamA ? match.teamB : match.teamA;
    const matchPhase = match.stage ? match.stage.toUpperCase() : null;
    const resultText = match.result || 'Completed';
    const resultType = resultText.toLowerCase().includes('won') ? 'win'
        : resultText.toLowerCase().includes('lost') ? 'loss'
            : 'other';
    const performanceNote = batting && !batting.dismissed ? 'Not Out' : bowling ? `${bowling.overs || bowling.totalOvers || '0.0'} overs` : 'Finished';

    return {
        id: match.id,
        scoreLabel: primaryScore,
        secondaryLabel: secondaryScore,
        detailLabel: `${opponentSide ? `vs ${opponentSide.name}` : 'Match'}${matchPhase ? ` • ${matchPhase}` : ''}`,
        venue: match.venue || 'Local Ground',
        dateLabel: formatDateLabel(match.date),
        resultLabel: resultText.toUpperCase(),
        resultType,
        performanceNote
    };
};

export const PlayerProfile = ({ playerId, onBack, onViewAllMatches }) => {
    const [player, setPlayer] = useState(null);
    const [loading, setLoading] = useState(true);
    const [recentMatches, setRecentMatches] = useState([]);
    const [actionNotice, setActionNotice] = useState('');

    useEffect(() => {
        let mounted = true;
        const loadPlayer = async () => {
            if (!playerId) return;
            setLoading(true);
            try {
                let [data, publicMap, localMatches, cloudMatches] = await Promise.all([
                    playersDB.getById(playerId),
                    fetchPublicPlayersByIds([playerId]).catch(() => ({})),
                    matchesDB.getAll().catch(() => []),
                    fetchPublicMatchesByPlayerId(playerId).catch(() => null)
                ]);

                const publicPlayer = publicMap?.[playerId];
                if (!data && publicPlayer) {
                    data = {
                        ...publicPlayer,
                        stats: defaultStats,
                        badges: []
                    };
                }

                if (!data) {
                    const allTeams = await teamsDB.getAll().catch(() => []);
                    for (const team of allTeams || []) {
                        const fallbackName = team?.playerNames?.[playerId];
                        if (fallbackName) {
                            data = {
                                id: playerId,
                                name: fallbackName,
                                stats: defaultStats,
                                isPublicProfile: true
                            };
                            break;
                        }
                    }
                }

                if (data) {
                    const cloudFetchSucceeded = Array.isArray(cloudMatches);
                    if (cloudFetchSucceeded) {
                        const mergedMap = new Map();
                        cloudMatches.forEach(m => {
                            if (m?.id) mergedMap.set(m.id, m);
                        });
                        (localMatches || []).forEach(m => {
                            if (m?.id) mergedMap.set(m.id, m);
                        });
                        const { stats, badges } = computeCareerStatsFromMatches(
                            Array.from(mergedMap.values()),
                            playerId,
                            data.badges || []
                        );
                        data = { ...data, stats, badges };
                    } else {
                        const hasCachedStats = Boolean(
                            data?.stats && (
                                Number(data.stats.matches) > 0 ||
                                Number(data.stats.batting?.innings) > 0 ||
                                Number(data.stats.bowling?.innings) > 0
                            )
                        );
                        if (!hasCachedStats && (localMatches || []).length > 0) {
                            const { stats, badges } = computeCareerStatsFromMatches(
                                localMatches,
                                playerId,
                                data.badges || []
                            );
                            data = { ...data, stats, badges };
                        }
                    }
                }

                if (mounted) setPlayer(data);
            } catch (err) {
                console.error('Failed to load player profile:', err);
            } finally {
                if (mounted) setLoading(false);
            }
        };
        loadPlayer();
        return () => { mounted = false; };
    }, [playerId]);

    useEffect(() => {
        let cancelled = false;
        const loadRecentGames = async () => {
            if (!playerId) return;
            try {
                const [localMatches, cloudMatches] = await Promise.all([
                    matchesDB.getAll(),
                    fetchPublicMatchesByPlayerId(playerId).catch(() => [])
                ]);
                const mergedMap = new Map();
                [...(cloudMatches || []), ...(localMatches || [])].forEach(m => {
                    if (m?.id) mergedMap.set(m.id, m);
                });
                const completedMatches = Array.from(mergedMap.values())
                    .filter(match => match.status === 'COMPLETED' && Array.isArray(match.innings))
                    .sort((a, b) => (Number(b.date) || 0) - (Number(a.date) || 0));

                const filteredMatches = completedMatches
                    .filter(match => {
                        if (includesPlayer(match.teamA, playerId) || includesPlayer(match.teamB, playerId)) return true;
                        const { batting, bowling } = findPlayerStatsInMatch(match, playerId);
                        return Boolean(batting || bowling);
                    })
                    .slice(0, 3)
                    .map(match => buildRecentMatchCard(match, playerId));

                if (!cancelled) setRecentMatches(filteredMatches);
            } catch (err) {
                console.error('Failed to load recent matches for player:', err);
            }
        };
        loadRecentGames();
        return () => { cancelled = true; };
    }, [playerId]);

    if (loading) {
        return <div className="loading" style={{ padding: '2rem', textAlign: 'center' }}>Loading profile...</div>;
    }

    if (!player) {
        return (
            <EmptyState
                icon="🙍"
                title="Player not found"
                description="We couldn't locate that player. Try selecting another profile."
            >
                <Button onClick={onBack}>Go Back</Button>
            </EmptyState>
        );
    }

    const batting = player.stats?.batting || defaultStats.batting;
    const bowling = player.stats?.bowling || defaultStats.bowling;
    const dismissals = Math.max(batting.innings - batting.notOuts, 0);
    const average = dismissals > 0 ? (batting.runs / dismissals).toFixed(2) : batting.runs > 0 ? batting.runs.toFixed(2) : '0.00';
    const strikeRate = batting.balls > 0 ? ((batting.runs / batting.balls) * 100).toFixed(2) : '0.00';
    const matchesPlayed = player.stats?.matches ?? Math.max(batting.innings, bowling.innings);
    const heroRole = player.role || (batting.runs >= bowling.wickets ? 'Batsman' : 'Bowler');
    const heroCountry = player.country || player.location || 'India';
    const heroImage = player.profilePhotoUrl || player.photoUrl || player.avatarUrl || player.imageUrl;
    const playerBio = player.description || player.about || player.bio || 'No biography provided yet.';
    const bornLabel = player.dob ? new Date(player.dob).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not added';
    const battingStyle = player.battingStyle || player.style?.batting || 'Right Handed Bat';
    const bowlingStyle = player.bowlingStyle || player.style?.bowling || 'Right-arm Medium';
    const fullName = player.fullName || player.name;

    const handleShareProfile = async () => {
        const shareUrl = window.location.origin;
        const summaryText = `${fullName} (${heroRole}) — ${matchesPlayed} Matches, ${batting.runs} Runs, ${bowling.wickets} Wickets on StreetScorer`;
        const shareText = `${summaryText}\n${shareUrl}`;

        if (navigator.share) {
            try {
                await navigator.share({
                    title: `${fullName} — StreetScorer`,
                    text: summaryText,
                    url: shareUrl
                });
                setActionNotice('Profile shared.');
                return;
            } catch (err) {
                if (err?.name === 'AbortError') return;
            }
        }

        if (navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(shareText);
                setActionNotice('Profile summary copied to clipboard.');
                return;
            } catch {
                // Fall through to unsupported notice
            }
        }

        setActionNotice('Sharing is not supported on this browser.');
    };

    const heroActions = (
        <div className="player-profile-hero-actions">
            <Button onClick={() => setActionNotice('Following players is not supported yet.')} style={{ borderRadius: '999px' }}>Follow</Button>
            <Button variant="secondary" onClick={() => setActionNotice('Player comparison is not supported yet.')} style={{ borderRadius: '999px' }}>Compare</Button>
        </div>
    );

    const statCards = [
        { label: 'Matches', value: matchesPlayed },
        { label: 'Runs', value: batting.runs },
        { label: 'Wickets', value: bowling.wickets },
        { label: 'Average', value: average },
        { label: 'Strike Rate', value: strikeRate }
    ];

    return (
        <div className="player-profile-screen">
            <div className="player-profile-hero">
                <div className="player-profile-top-bar">
                    <button onClick={onBack} className="player-profile-icon-btn" aria-label="Back to teams">←</button>
                    <div>
                        <button type="button" onClick={handleShareProfile} className="player-profile-icon-btn" aria-label="Share profile">↗</button>
                    </div>
                </div>
                <div className="player-profile-hero-body">
                    <div className="player-profile-avatar-wrap">
                        {heroImage ? (
                            <img src={heroImage} alt={fullName} className="player-profile-avatar" />
                        ) : (
                            <div className="player-profile-avatar-fallback">{fullName?.charAt(0)}</div>
                        )}
                    </div>
                    <div>
                        <p className="player-profile-role">{heroRole}</p>
                        <h2>{fullName}</h2>
                        <p className="player-profile-location">{heroCountry}</p>
                    </div>
                    {heroActions}
                </div>
                {actionNotice && (
                    <p role="status" style={{ marginTop: '0.75rem', marginBottom: 0, fontSize: '0.84rem', color: 'rgba(255, 255, 255, 0.9)', textAlign: 'center' }}>
                        {actionNotice}
                    </p>
                )}
            </div>

            <div className="player-profile-stats-grid">
                {statCards.map(stat => (
                    <div key={stat.label} className="player-profile-stat-card">
                        <div className="player-profile-stat-value">{stat.value}</div>
                        <div className="player-profile-stat-label">{stat.label}</div>
                    </div>
                ))}
            </div>

            <section className="player-profile-section">
                <div className="player-profile-section-heading">
                    <h3>Recent Form</h3>
                    <button className="text-link" type="button" onClick={() => (onViewAllMatches ? onViewAllMatches(playerId) : onBack())}>View All</button>
                </div>
                {recentMatches.length === 0 ? (
                    <div className="player-profile-empty">
                        <p>No completed matches recorded yet.</p>
                    </div>
                ) : (
                    <div className="player-profile-recent-list">
                        {recentMatches.map(match => (
                            <div key={match.id} className="player-profile-recent-card">
                                <div className="recent-score-row">
                                    <div className="recent-score">{match.scoreLabel}</div>
                                    {match.secondaryLabel && <div className="recent-score-sub">{match.secondaryLabel}</div>}
                                </div>
                                <div className="recent-detail">{match.detailLabel}</div>
                                <div className="recent-meta">
                                    <span>{match.venue}</span>
                                    <span>{match.dateLabel}</span>
                                </div>
                                <div className="recent-note">{match.performanceNote}</div>
                                <div className={`recent-result-pill recent-result-${match.resultType}`}>
                                    {match.resultLabel}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <section className="player-profile-section">
                <div className="player-profile-section-heading">
                    <h3>Player Bio</h3>
                </div>
                <div className="player-profile-bio-grid">
                    <div>
                        <span>Full Name</span>
                        <strong>{fullName}</strong>
                    </div>
                    <div>
                        <span>Born</span>
                        <strong>{bornLabel}</strong>
                    </div>
                    <div>
                        <span>Batting Style</span>
                        <strong>{battingStyle}</strong>
                    </div>
                    <div>
                        <span>Bowling Style</span>
                        <strong>{bowlingStyle}</strong>
                    </div>
                </div>
                <p className="player-profile-description">{playerBio}</p>
            </section>
        </div>
    );
};
