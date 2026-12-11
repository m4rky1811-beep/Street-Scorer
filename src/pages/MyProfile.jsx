import React, { useEffect, useState, useCallback } from 'react';
import { EmptyState, Button } from '../components/Common';
import { playersDB, teamsDB, matchesDB } from '../utils/db';
import { fetchPublicMatches } from '../utils/syncService';
import { computeCareerStatsFromMatches } from '../utils/playerStats';

const formatRole = (profile = {}) => {
    const { playerType, battingStyle, bowlingStyle } = profile;
    const bat = battingStyle ? battingStyle.split('-')[0] : 'Right';
    const bowl = bowlingStyle ? bowlingStyle.split(' ')[0] : 'Right';

    if (playerType === 'all-rounder') return `${bat} Hand All-Rounder`;
    if (playerType === 'batsman') return `${bat} Hand Batter`;
    if (playerType === 'bowler') return `${bowl} Arm Bowler`;
    return 'Street Scorer Player';
};

const getBattingAverage = (batting) => {
    if (!batting) return '0.00';
    const dismissals = batting.innings - batting.notOuts;
    if (dismissals <= 0) return batting.runs > 0 ? batting.runs.toFixed(2) : '0.00';
    return (batting.runs / dismissals).toFixed(2);
};

const getStrikeRate = (batting) => {
    if (!batting?.balls) return '0.00';
    return ((batting.runs / batting.balls) * 100).toFixed(2);
};

const getEconomy = (bowling) => {
    if (!bowling?.ballsBowled) return '0.00';
    return ((bowling.runsConceded / bowling.ballsBowled) * 6).toFixed(2);
};

const getBowlingAverage = (bowling) => {
    if (!bowling?.wickets) return '0.00';
    return (bowling.runsConceded / bowling.wickets).toFixed(2);
};

const infoValue = (value) => value || 'Not added';

export const MyProfile = ({ user, userProfile, onBack, onEdit }) => {
    const [activeTab, setActiveTab] = useState('bio');
    const [linkedPlayer, setLinkedPlayer] = useState(null);
    const [teams, setTeams] = useState([]);
    const [loading, setLoading] = useState(true);

    const loadProfileContext = useCallback(async () => {
        setLoading(true);
        try {
            if (!user) {
                setLinkedPlayer(null);
                setTeams([]);
                return;
            }

            const player = await playersDB.resolveForUser(user, userProfile);

            if (player?.id) {
                const [allTeams, localMatches, cloudMatches] = await Promise.all([
                    teamsDB.getAll(),
                    matchesDB.getAll().catch(() => []),
                    fetchPublicMatches().catch(() => null)
                ]);
                const cloudFetchSucceeded = Array.isArray(cloudMatches);
                let effectivePlayer = player;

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
                        player.id,
                        player.badges || []
                    );
                    effectivePlayer = { ...player, stats, badges };
                    playersDB.save({ ...effectivePlayer, isDirty: 0 }, true).catch(() => { });
                } else {
                    const hasCachedStats = Boolean(
                        player?.stats && (
                            Number(player.stats.matches) > 0 ||
                            Number(player.stats.batting?.innings) > 0 ||
                            Number(player.stats.bowling?.innings) > 0
                        )
                    );
                    if (!hasCachedStats && (localMatches || []).length > 0) {
                        const { stats, badges } = computeCareerStatsFromMatches(
                            localMatches,
                            player.id,
                            player.badges || []
                        );
                        effectivePlayer = { ...player, stats, badges };
                    }
                }
                setLinkedPlayer(effectivePlayer);

                const linkedTeams = (allTeams || []).filter(team =>
                    (team.players || []).some(playerRef => {
                        const playerId = typeof playerRef === 'string' ? playerRef : playerRef?.id;
                        return playerId === player.id;
                    })
                );
                setTeams(linkedTeams);
            } else {
                setLinkedPlayer(player || null);
                setTeams([]);
            }
        } catch (error) {
            console.error('Failed to load my profile context:', error);
            setLinkedPlayer(null);
            setTeams([]);
        } finally {
            setLoading(false);
        }
    }, [user, userProfile]);

    useEffect(() => {
        loadProfileContext();
    }, [loadProfileContext]);

    if (!user) {
        return (
            <EmptyState
                icon="👤"
                title="Sign in to view your profile"
                description="Your personal cricket profile is available after login."
            />
        );
    }

    if (loading) {
        return <div style={{ textAlign: 'center', padding: '2rem' }}>Loading profile...</div>;
    }

    if (!userProfile) {
        return (
            <EmptyState
                icon="👤"
                title="Profile not set up yet"
                description="Complete your profile to unlock your player view."
            >
                <Button onClick={onEdit}>Set Up Profile</Button>
            </EmptyState>
        );
    }

    const batting = linkedPlayer?.stats?.batting || { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 };
    const bowling = linkedPlayer?.stats?.bowling || { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 };
    const profileName = userProfile?.fullName || user?.displayName || 'My Profile';
    const locationLabel = userProfile?.city ? userProfile.city.toUpperCase() : 'PLAYER PROFILE';
    const heroImage = userProfile?.profilePhotoUrl || user?.photoURL || '';
    const aboutText = userProfile?.about || `${profileName} plays as a ${formatRole(userProfile).toLowerCase()}. Match history and career stats are linked using the mobile number saved in profile details.`;
    const careerMatches = linkedPlayer?.stats?.matches ?? Math.max(batting.innings, bowling.innings);
    const tabs = [
        { id: 'bio', label: 'Bio' },
        { id: 'batting', label: 'Batting' },
        { id: 'bowling', label: 'Bowling' },
        { id: 'career', label: 'Career' }
    ];

    return (
        <div className="my-profile-screen">
            <section className="my-profile-hero">
                {heroImage && <div className="my-profile-hero-image" style={{ backgroundImage: `url(${heroImage})` }} />}
                <div className="my-profile-hero-overlay" />
                <button className="my-profile-back" onClick={onBack} aria-label="Back">
                    ←
                </button>
                <div className="my-profile-cricket-ball" />

                <div className="my-profile-hero-content">
                    <div className="my-profile-avatar-wrap">
                        {heroImage ? (
                            <img src={heroImage} alt={profileName} className="my-profile-avatar" />
                        ) : (
                            <div className="my-profile-avatar my-profile-avatar-fallback">
                                {profileName.charAt(0).toUpperCase()}
                            </div>
                        )}
                    </div>
                    <h1>{profileName}</h1>
                    <p>{userProfile?.username ? `@${userProfile.username} · ${locationLabel}` : locationLabel}</p>
                    <div className="my-profile-hero-actions">
                        <button className="my-profile-chip-btn" onClick={onEdit}>Edit Profile</button>
                    </div>
                </div>
            </section>

            <div className="my-profile-tabs">
                {tabs.map(tab => (
                    <button
                        key={tab.id}
                        className={`my-profile-tab ${activeTab === tab.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            <div className="my-profile-body">
                {activeTab === 'bio' && (
                    <>
                        <section className="my-profile-panel">
                            <h3>Personal Information</h3>
                            <div className="my-profile-info-list">
                                <div className="my-profile-info-row"><span>Username</span><strong>{userProfile?.username ? `@${userProfile.username}` : 'Not set (tap Edit Profile)'}</strong></div>
                                <div className="my-profile-info-row"><span>Born</span><strong>{userProfile?.dob ? new Date(userProfile.dob).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not added'}</strong></div>
                                <div className="my-profile-info-row"><span>Mobile</span><strong>{infoValue(userProfile?.mobileNumber)}</strong></div>
                                <div className="my-profile-info-row"><span>Batting Style</span><strong>{infoValue(userProfile?.battingStyle)}</strong></div>
                                <div className="my-profile-info-row"><span>Bowling Style</span><strong>{infoValue(userProfile?.bowlingStyle)}</strong></div>
                                <div className="my-profile-info-row"><span>City</span><strong>{infoValue(userProfile?.city)}</strong></div>
                                <div className="my-profile-info-row"><span>Jersey</span><strong>{userProfile?.jerseyNumber || 'Not added'}</strong></div>
                            </div>
                        </section>

                        <section className="my-profile-panel">
                            <h3>Teams</h3>
                            {teams.length > 0 ? (
                                <p>{teams.map(team => team.name).join(', ')}</p>
                            ) : (
                                <p className="my-profile-muted">No linked teams found yet for this mobile number.</p>
                            )}
                        </section>

                        <section className="my-profile-panel">
                            <h3>About</h3>
                            <p>{aboutText}</p>
                        </section>
                    </>
                )}

                {activeTab === 'batting' && (
                    <section className="my-profile-panel">
                        <h3>Batting</h3>
                        <div className="my-profile-stat-grid">
                            <div><span>Matches</span><strong>{careerMatches}</strong></div>
                            <div><span>Innings</span><strong>{batting.innings}</strong></div>
                            <div><span>Runs</span><strong>{batting.runs}</strong></div>
                            <div><span>Balls</span><strong>{batting.balls}</strong></div>
                            <div><span>Average</span><strong>{getBattingAverage(batting)}</strong></div>
                            <div><span>Strike Rate</span><strong>{getStrikeRate(batting)}</strong></div>
                            <div><span>Not Outs</span><strong>{batting.notOuts}</strong></div>
                            <div><span>Fours</span><strong>{batting.fours}</strong></div>
                            <div><span>Sixes</span><strong>{batting.sixes}</strong></div>
                        </div>
                    </section>
                )}

                {activeTab === 'bowling' && (
                    <section className="my-profile-panel">
                        <h3>Bowling</h3>
                        <div className="my-profile-stat-grid">
                            <div><span>Matches</span><strong>{careerMatches}</strong></div>
                            <div><span>Innings</span><strong>{bowling.innings}</strong></div>
                            <div><span>Wickets</span><strong>{bowling.wickets}</strong></div>
                            <div><span>Overs</span><strong>{Math.floor(bowling.ballsBowled / 6)}.{bowling.ballsBowled % 6}</strong></div>
                            <div><span>Economy</span><strong>{getEconomy(bowling)}</strong></div>
                            <div><span>Average</span><strong>{getBowlingAverage(bowling)}</strong></div>
                            <div><span>Runs</span><strong>{bowling.runsConceded}</strong></div>
                            <div><span>Maidens</span><strong>{bowling.maidens}</strong></div>
                        </div>
                    </section>
                )}

                {activeTab === 'career' && (
                    <>
                        <section className="my-profile-panel">
                            <h3>Career Snapshot</h3>
                            <div className="my-profile-stat-grid">
                                <div><span>Matches</span><strong>{careerMatches}</strong></div>
                                <div><span>Total Runs</span><strong>{batting.runs}</strong></div>
                                <div><span>Total Wickets</span><strong>{bowling.wickets}</strong></div>
                                <div><span>Role</span><strong>{formatRole(userProfile)}</strong></div>
                            </div>
                        </section>

                        <section className="my-profile-panel">
                            <h3>Badges</h3>
                            {linkedPlayer?.badges?.length ? (
                                <div className="my-profile-badges">
                                    {linkedPlayer.badges.map(badge => (
                                        <span key={badge} className="my-profile-badge">{badge}</span>
                                    ))}
                                </div>
                            ) : (
                                <p className="my-profile-muted">No badges earned yet.</p>
                            )}
                        </section>
                    </>
                )}

                {!linkedPlayer && (
                    <section className="my-profile-note">
                        Stats will appear here after your profile mobile number matches a player added into a team.
                    </section>
                )}
            </div>
        </div>
    );
};
