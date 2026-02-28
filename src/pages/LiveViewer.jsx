import React, { useState, useEffect, useMemo, useRef } from 'react';
import { db } from '../firebase';
import { doc, onSnapshot, collection, query, where } from 'firebase/firestore';
import { calculatePointsTable } from '../utils/tournamentUtils';
import { Card, Button, EmptyState, TeamAvatar } from '../components/Common';
import { Scorecard } from './Scorecard';

export const LiveViewer = ({ tournamentId, onHome }) => {
    const [tournament, setTournament] = useState(null);
    const [matches, setMatches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [showIntro, setShowIntro] = useState(true);

    // View State
    const [selectedMatchId, setSelectedMatchId] = useState(null);
    const [activeTab, setActiveTab] = useState('HUB'); // 'HUB', 'LIVE', 'SCORECARD', 'INFO'

    const ballsStripRef = useRef(null);

    const activeMatch = useMemo(() => {
        return matches.find(m => m.id === selectedMatchId) || null;
    }, [matches, selectedMatchId]);

    // Auto-scroll Latest Balls in LIVE tab
    useEffect(() => {
        if (activeTab === 'LIVE' && ballsStripRef.current) {
            const scrollContainer = ballsStripRef.current;
            // Use a small timeout to ensure DOM has updated with new ball
            const timer = setTimeout(() => {
                scrollContainer.scrollTo({
                    left: scrollContainer.scrollWidth,
                    behavior: 'smooth'
                });
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [activeMatch?.innings, activeTab]);

    useEffect(() => {
        if (!tournamentId) {
            setError("Invalid Tournament link.");
            setLoading(false);
            return;
        }

        // 1. Listen to Tournament Document
        const tourRef = doc(db, "tournaments", tournamentId);
        const unsubTour = onSnapshot(tourRef, (docSnap) => {
            if (docSnap.exists()) {
                setTournament(docSnap.data());
                setError(null);
            } else {
                setError("Tournament not found. It might have been deleted or the link is incorrect.");
            }
            setLoading(false);
            // Auto-hide intro after a short delay once data starts arriving
            setTimeout(() => setShowIntro(false), 800);
        }, (err) => {
            console.error("DEBUG: Firestore Tour Error:", {
                code: err.code,
                message: err.message,
                name: err.name,
                stack: err.stack
            });
            setError(`Connect failed: [${err.code}] ${err.message || 'Unknown error'}. Check your internet connection or link permissions.`);
            setLoading(false);
        });

        // 2. Listen to Matches collection for this tournament
        const matchesRef = collection(db, "matches");
        const q = query(
            matchesRef,
            where("tournamentId", "==", tournamentId),
            where("isPublic", "==", true)
        );
        const unsubMatches = onSnapshot(q, (querySnap) => {
            const matchesData = [];
            querySnap.forEach((doc) => {
                matchesData.push(doc.data());
            });
            setMatches(matchesData);
        }, (err) => {
            console.error("DEBUG: Firestore Matches Error:", {
                code: err.code,
                message: err.message,
                name: err.name,
                stack: err.stack
            });
        });

        return () => {
            unsubTour();
            unsubMatches();
        };
    }, [tournamentId]);

    useEffect(() => {
        if (matches.length > 0 && !selectedMatchId) {
            const liveMatch = matches.find(m => m.status === 'LIVE');
            if (liveMatch) {
                setSelectedMatchId(liveMatch.id);
                if (activeTab === 'HUB') setActiveTab('LIVE');
            } else {
                // Find most recent completed match
                const completed = [...matches]
                    .filter(m => m.status === 'COMPLETED')
                    .sort((a, b) => new Date(b.date) - new Date(a.date));

                if (completed.length > 0) {
                    setSelectedMatchId(completed[0].id);
                    if (activeTab === 'HUB') setActiveTab('LIVE');
                }
            }
        }
    }, [matches, selectedMatchId]);

    if (loading) return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: '20px' }}>
            <div className="loading-spinner" style={{ width: '40px', height: '40px', border: '4px solid rgba(255,255,255,0.1)', borderTopColor: tournament?.themeColor || 'var(--primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
            <p style={{ color: 'var(--text-secondary)' }}>Connecting to Live Dashboard...</p>
        </div>
    );

    if (error) return (
        <EmptyState icon="🚫" title="Oops!" description={error}>
            <Button onClick={onHome}>Go Home</Button>
        </EmptyState>
    );

    const isGroupFormat = tournament.format === 'GROUPS_KNOCKOUT';
    const getTeamName = (id) => tournament.teams.find(t => t.id === id)?.name || 'Unknown Team';

    // --- RENDER HELPERS ---

    const renderLiveTab = () => {
        if (!activeMatch) return (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
                Select a match from the Hub to see live scores.
            </div>
        );

        const inn = activeMatch.innings[activeMatch.currentInningsIndex];
        const isSecondInnings = activeMatch.currentInningsIndex === 1;
        const overStr = `${Math.floor(inn.totalBalls / 6)}.${inn.totalBalls % 6}`;
        const crr = (inn.totalRuns / (inn.totalBalls / 6 || 1)).toFixed(2);

        const striker = inn.battingStats?.find(p => p.id === inn.strikerId);
        const nonStriker = inn.battingStats?.find(p => p.id === inn.nonStrikerId);
        const bowler = inn.bowlingStats?.find(p => p.id === inn.currentBowlerId);

        // Status Strip Logic
        let statusMessage = "";
        let statusType = "info"; // info, success, warning

        if (activeMatch.status === 'COMPLETED') {
            statusMessage = activeMatch.result || "Match Completed";
            statusType = "success";
        } else if (isSecondInnings) {
            const target = activeMatch.innings[0].totalRuns + 1;
            const runsNeeded = Math.max(0, target - inn.totalRuns);
            const ballsRem = Math.max(0, (activeMatch.oversPerInnings * 6) - inn.totalBalls);
            statusMessage = `Need ${runsNeeded} runs in ${ballsRem} balls`;
            statusType = "warning";
        } else {
            statusMessage = `${getTeamName(inn.battingTeamId)} is batting`;
            if (activeMatch.tossWinnerTeamId) {
                statusMessage = `${getTeamName(activeMatch.tossWinnerTeamId)} won toss & elected to ${activeMatch.tossDecision}`;
            }
        }

        // Recent Balls Formatting
        const renderBall = (ball, idx, isLast) => {
            let typeClass = "";
            let label = ball.runs;

            if (ball.isWicket) {
                typeClass = "ball-wicket";
                label = "W";
            } else if (ball.runs === 6) {
                typeClass = "ball-six";
            } else if (ball.runs === 4) {
                typeClass = "ball-four";
            } else if (ball.extraType && ball.extraType !== 'NONE') {
                typeClass = "ball-extra";
                label = `${ball.runs}${ball.extraType.toLowerCase().charAt(0)}`;
            }

            return (
                <div key={idx} className={`ball-circle ${typeClass} ${isLast && activeMatch.status === 'LIVE' ? 'current-ball' : ''}`}>
                    {label}
                </div>
            );
        };

        const recentBalls = inn.balls.slice(-24);

        return (
            <div style={{ animation: 'fadeIn 0.3s ease-out' }}>
                {/* Sticky Score Header */}
                <div className="compact-score-header" style={{ borderLeft: `8px solid ${tournament.teams.find(t => t.id === inn.battingTeamId)?.color || 'var(--primary)'}` }}>
                    <div className="compact-score-team">
                        <TeamAvatar
                            name={getTeamName(inn.battingTeamId)}
                            logoUrl={tournament.teams.find(t => t.id === inn.battingTeamId)?.logoUrl}
                            color={tournament.teams.find(t => t.id === inn.battingTeamId)?.color}
                            size="24px" fontSize="0.7rem"
                        />
                        <span>{getTeamName(inn.battingTeamId)}</span>
                    </div>
                    <div className="compact-score-value">
                        {inn.totalRuns}<span className="compact-score-wickets">/{inn.totalWickets}</span>
                        <span className="compact-overs">({overStr})</span>
                    </div>
                </div>

                {/* Status Strip */}
                <div className="status-strip" style={{
                    background: statusType === 'warning' ? 'rgba(245, 158, 11, 0.1)' : `${tournament.themeColor || '#0d9488'}1a`,
                    borderColor: statusType === 'warning' ? 'rgba(245, 158, 11, 0.2)' : `${tournament.themeColor || '#0d9488'}33`,
                    color: statusType === 'warning' ? 'var(--accent)' : (tournament.themeColor || 'var(--primary)')
                }}>
                    {statusMessage}
                </div>

                {/* Recent Balls Strip */}
                <div className="recent-balls-parent">
                    <div className="crex-label">Recent Balls</div>
                    <div className="recent-balls-strip" ref={ballsStripRef}>
                        {inn.balls.length === 0 ? (
                            <div style={{ fontSize: '0.8rem', opacity: 0.3 }}>Waiting for first ball...</div>
                        ) : (
                            recentBalls.map((ball, idx) => {
                                const absoluteIdx = inn.balls.length - (recentBalls.length - idx);
                                const isOverStart = absoluteIdx > 0 && absoluteIdx % 6 === 0;
                                const isLast = idx === recentBalls.length - 1;

                                return (
                                    <React.Fragment key={idx}>
                                        {isOverStart && <div className="over-separator"></div>}
                                        {renderBall(ball, idx, isLast)}
                                    </React.Fragment>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* CRR / RRR Row */}
                <div style={{ display: 'flex', gap: '20px', margin: '15px 0', padding: '10px 0', borderTop: '1px solid var(--glass-border)', borderBottom: '1px solid var(--glass-border)' }}>
                    <div>
                        <div className="crex-label">CRR</div>
                        <div style={{ fontWeight: '800' }}>{crr}</div>
                    </div>
                    {isSecondInnings && activeMatch.status === 'LIVE' && (
                        <div>
                            <div className="crex-label">RRR</div>
                            <div style={{ fontWeight: '800' }}>
                                {((Math.max(0, (activeMatch.innings[0].totalRuns + 1 - inn.totalRuns)) / (Math.max(1, (activeMatch.oversPerInnings * 6) - inn.totalBalls) / 6))).toFixed(2)}
                            </div>
                        </div>
                    )}
                </div>

                {/* Batsmen List */}
                <div style={{ marginBottom: '20px' }}>
                    <div className="compact-player-row">
                        <div className="compact-player-name">
                            {striker ? striker.name : 'Waiting...'} {striker && <span style={{ color: 'var(--primary)' }}>*</span>}
                        </div>
                        <div className="compact-player-stats">
                            {striker ? `${striker.runs}(${striker.balls})` : '-'}
                        </div>
                    </div>
                    <div className="compact-player-row">
                        <div className="compact-player-name">
                            {nonStriker ? nonStriker.name : 'Waiting...'}
                        </div>
                        <div className="compact-player-stats">
                            {nonStriker ? `${nonStriker.runs}(${nonStriker.balls})` : '-'}
                        </div>
                    </div>
                </div>

                {/* Bowler Info */}
                <div className="compact-player-row" style={{ borderBottom: 'none', background: 'rgba(255,255,255,0.02)', padding: '12px', borderRadius: '8px' }}>
                    <div>
                        <div className="crex-label">Current Bowler</div>
                        <div className="compact-player-name">{bowler ? bowler.name : 'Waiting...'}</div>
                    </div>
                    <div className="compact-player-stats">
                        {bowler ? `${bowler.wickets}-${bowler.runs}` : '-'}
                        <div className="compact-player-secondary">
                            {bowler ? `${bowler.overs} ov` : ''}
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const renderInfoTab = () => {
        return (
            <div style={{ animation: 'fadeIn 0.3s ease-out' }}>
                <Card style={{ marginBottom: '1.5rem' }}>
                    <h3 style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '10px', marginTop: 0 }}>Tournament</h3>
                    <div style={{ display: 'grid', gap: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Name</span>
                            <span style={{ fontWeight: 'bold' }}>{tournament.name}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Format</span>
                            <span style={{ fontWeight: 'bold' }}>{tournament.format?.replace('_', ' ')}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Teams</span>
                            <span style={{ fontWeight: 'bold' }}>{tournament.teams?.length || 0}</span>
                        </div>
                    </div>
                </Card>

                {activeMatch ? (
                    <Card style={{ marginBottom: '1.5rem' }}>
                        <h3 style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '10px', marginTop: 0 }}>Match Details</h3>
                        <div style={{ display: 'grid', gap: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: 'var(--text-secondary)' }}>Match Number</span>
                                <span style={{ fontWeight: 'bold' }}>{activeMatch.fixtureId?.startsWith('manual-') ? 'Friendly' : activeMatch.fixtureId}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: 'var(--text-secondary)' }}>Stage</span>
                                <span style={{ fontWeight: 'bold' }}>{activeMatch.stage?.replace('_', ' ')}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: 'var(--text-secondary)' }}>Max Overs</span>
                                <span style={{ fontWeight: 'bold' }}>{activeMatch.oversPerInnings} per side</span>
                            </div>
                            {activeMatch.tossWinnerTeamId && (
                                <div style={{ marginTop: '10px', padding: '12px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px' }}>
                                    <div style={{ fontSize: '0.7rem', color: 'var(--primary)', textTransform: 'uppercase', marginBottom: '4px' }}>Toss</div>
                                    <div style={{ fontSize: '0.9rem' }}>
                                        {getTeamName(activeMatch.tossWinnerTeamId)} won and chose to {activeMatch.tossDecision}
                                    </div>
                                </div>
                            )}
                        </div>
                    </Card>
                ) : (
                    <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                        💡 Select a match from the HUB to see specific match details.
                    </div>
                )}

                <div style={{ textAlign: 'center', padding: '20px' }}>
                    <Button variant="secondary" onClick={() => setActiveTab('HUB')}>View Other Fixtures</Button>
                </div>
            </div>
        );
    };

    const renderScorecardTab = () => {
        if (!activeMatch) return (
            <div style={{ textAlign: 'center', padding: '60px 20px' }}>
                <div style={{ fontSize: '3rem', marginBottom: '20px' }}>📊</div>
                <h3>No Match Selected</h3>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '20px' }}>Please select a match from the HUB to view its scorecard.</p>
                <Button onClick={() => setActiveTab('HUB')}>Go to HUB</Button>
            </div>
        );
        return <Scorecard match={activeMatch} isReadOnly={true} />;
    };

    const renderHubTab = () => {
        // Calculate points table
        const getStandingsForTeams = (teamList) => {
            const stageFilter = isGroupFormat ? 'GROUP_STAGE' : 'LEAGUE';
            const relevantMatches = matches.filter(m =>
                m.stage === stageFilter &&
                teamList.some(t => t.id === m.teamA.id)
            );
            return calculatePointsTable(relevantMatches, teamList);
        };

        const groupStandings = isGroupFormat
            ? tournament.groups.reduce((acc, group) => {
                acc[group.name] = getStandingsForTeams(group.teams);
                return acc;
            }, {})
            : { 'Standings': getStandingsForTeams(tournament.teams) };

        return (
            <div style={{ animation: 'fadeIn 0.3s ease-out' }}>
                {/* Fixtures */}
                <div style={{ marginBottom: '2.5rem' }}>
                    <h3 style={{ textTransform: 'uppercase', fontSize: '0.8rem', color: tournament.themeColor || 'var(--primary)', marginBottom: '1rem', borderLeft: `3px solid ${tournament.themeColor || 'var(--primary)'}`, paddingLeft: '10px' }}>Fixtures</h3>
                    {matches.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.02)', borderRadius: '12px' }}>No matches recorded yet.</div>
                    ) : (
                        <div style={{ display: 'grid', gap: '10px' }}>
                            {[...matches].sort((a, b) => new Date(b.date) - new Date(a.date)).map(m => (
                                <Card key={m.id} className="clickable" style={{ padding: '12px', cursor: 'pointer', borderLeft: m.status === 'LIVE' ? '4px solid var(--primary)' : 'none' }} onClick={() => { setSelectedMatchId(m.id); setActiveTab('LIVE'); }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                                {m.status === 'LIVE' && <span className="pulse-dot" style={{ width: '8px', height: '8px', background: tournament.themeColor || 'var(--primary)', borderRadius: '50%' }}></span>}
                                                <span style={{ fontSize: '0.7rem', color: m.status === 'LIVE' ? (tournament.themeColor || 'var(--primary)') : 'var(--text-secondary)', fontWeight: 'bold' }}>{m.status}</span>
                                                <span style={{ fontSize: '0.7rem', opacity: 0.5 }}>• {m.stage?.replace('_', ' ')}</span>
                                            </div>
                                            <div style={{ fontWeight: 'bold', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                {(() => {
                                                    const t = tournament.teams.find(team => team.id === m.teamA.id);
                                                    return <TeamAvatar name={t?.name} logoUrl={t?.logoUrl} color={t?.color} size="20px" fontSize="0.6rem" />;
                                                })()}
                                                {m.teamA.name} <span style={{ opacity: 0.5, fontWeight: 'normal' }}>vs</span>
                                                {(() => {
                                                    const t = tournament.teams.find(team => team.id === m.teamB.id);
                                                    return <TeamAvatar name={t?.name} logoUrl={t?.logoUrl} color={t?.color} size="20px" fontSize="0.6rem" />;
                                                })()}
                                                {m.teamB.name}
                                            </div>
                                            {m.result && <div style={{ fontSize: '0.75rem', color: 'var(--success)', marginTop: '2px' }}>{m.result}</div>}
                                        </div>
                                        <div style={{ textAlign: 'right' }}>
                                            <div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>
                                                {m.innings[0]?.totalRuns}/{m.innings[0]?.totalWickets}
                                            </div>
                                            <div style={{ opacity: 0.5, fontSize: '0.8rem' }}>
                                                {m.innings[1] ? `${m.innings[1].totalRuns}/${m.innings[1].totalWickets}` : 'Waiting'}
                                            </div>
                                        </div>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    )}
                </div>

                {/* Standings */}
                <h3 style={{ textTransform: 'uppercase', fontSize: '0.8rem', color: tournament.themeColor || 'var(--primary)', marginBottom: '1rem', borderLeft: `3px solid ${tournament.themeColor || 'var(--primary)'}`, paddingLeft: '10px' }}>Points Table</h3>
                {Object.entries(groupStandings).map(([title, data]) => (
                    <div key={title} style={{ marginBottom: '2rem' }}>
                        {isGroupFormat && <div style={{ fontSize: '0.9rem', fontWeight: 'bold', marginBottom: '10px', color: 'var(--text-secondary)' }}>{title}</div>}
                        <Card style={{ padding: 0, overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                                <thead style={{ background: 'rgba(255,255,255,0.05)' }}>
                                    <tr>
                                        <th style={{ textAlign: 'left', padding: '10px' }}>Team</th>
                                        <th style={{ padding: '10px' }}>M</th>
                                        <th style={{ padding: '10px' }}>Pts</th>
                                        <th style={{ padding: '10px' }}>NRR</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.map(row => (
                                        <tr key={row.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                            <td style={{ padding: '10px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                {(() => {
                                                    const t = tournament.teams.find(team => team.id === row.id);
                                                    return <TeamAvatar name={t?.name} logoUrl={t?.logoUrl} color={t?.color} size="24px" fontSize="0.7rem" />;
                                                })()}
                                                {row.name}
                                            </td>
                                            <td style={{ textAlign: 'center', padding: '10px' }}>{row.played}</td>
                                            <td style={{ textAlign: 'center', padding: '10px', color: tournament.themeColor || 'var(--primary)', fontWeight: 'bold' }}>{row.points}</td>
                                            <td style={{ textAlign: 'center', padding: '10px', color: row.nrr >= 0 ? 'var(--success)' : 'var(--error)' }}>
                                                {row.nrr.toFixed(2)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Card>
                    </div>
                ))}

                <div style={{ textAlign: 'center', marginTop: '3rem', opacity: 0.5 }}>
                    <Button variant="secondary" onClick={onHome} style={{ fontSize: '0.8rem' }}>← Back to Main App</Button>
                </div>
            </div>
        );
    };

    return (
        <div className="viewer-mode" style={{ width: '100vw', maxWidth: '600px', margin: '0 auto', paddingBottom: '3rem', position: 'relative' }}>
            {/* Tournament Intro Header */}
            {showIntro && (
                <div className="entry-animation" style={{
                    position: 'absolute',
                    top: '20px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 2000,
                    background: 'rgba(0,0,0,0.8)',
                    padding: '8px 20px',
                    borderRadius: '20px',
                    border: '1px solid var(--stadium-highlight)',
                    backdropFilter: 'blur(5px)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    whiteSpace: 'nowrap'
                }}>
                    <span style={{ fontSize: '1.2rem' }}>🏆</span>
                    <span style={{ fontSize: '0.8rem', fontWeight: 'bold', letterSpacing: '1px', color: 'var(--stadium-highlight)' }}>TOURNAMENT LIVE</span>
                </div>
            )}

            {/* Context Navigation / Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '15px 0', marginBottom: '10px', borderBottom: '1px solid var(--glass-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <h2 onClick={() => setActiveTab('HUB')} style={{ margin: 0, fontSize: '1.2rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ opacity: 0.6 }}>🏆</span> {tournament.name}
                    </h2>
                </div>
                <div style={{ fontSize: '0.6rem', opacity: 0.3, fontWeight: 'bold' }}>v1.3.0</div>
            </div>

            {/* Main Tabs */}
            <div className="tabs" style={{ display: 'flex', gap: '5px', background: 'rgba(255,255,255,0.03)', padding: '4px', borderRadius: '12px', marginBottom: '20px', position: 'sticky', top: '10px', zIndex: 100, backdropFilter: 'blur(10px)' }}>
                <button
                    className={`tab-item ${activeTab === 'LIVE' ? 'active' : ''}`}
                    onClick={() => setActiveTab('LIVE')}
                    style={{ flex: 1, padding: '12px', border: 'none', background: activeTab === 'LIVE' ? 'var(--surface-light)' : 'transparent', color: activeTab === 'LIVE' ? (tournament.themeColor || 'var(--primary)') : 'var(--text-secondary)', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                    LIVE
                </button>
                <button
                    className={`tab-item ${activeTab === 'SCORECARD' ? 'active' : ''}`}
                    onClick={() => setActiveTab('SCORECARD')}
                    style={{ flex: 1, padding: '12px', border: 'none', background: activeTab === 'SCORECARD' ? 'var(--surface-light)' : 'transparent', color: activeTab === 'SCORECARD' ? (tournament.themeColor || 'var(--primary)') : 'var(--text-secondary)', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                    SCORECARD
                </button>
                <button
                    className={`tab-item ${activeTab === 'HUB' ? 'active' : ''}`}
                    onClick={() => setActiveTab('HUB')}
                    style={{ flex: 1, padding: '12px', border: 'none', background: activeTab === 'HUB' ? 'var(--surface-light)' : 'transparent', color: activeTab === 'HUB' ? (tournament.themeColor || 'var(--primary)') : 'var(--text-secondary)', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                    HUB
                </button>
                <button
                    className={`tab-item ${activeTab === 'INFO' ? 'active' : ''}`}
                    onClick={() => setActiveTab('INFO')}
                    style={{ flex: 1, padding: '12px', border: 'none', background: activeTab === 'INFO' ? 'var(--surface-light)' : 'transparent', color: activeTab === 'INFO' ? (tournament.themeColor || 'var(--primary)') : 'var(--text-secondary)', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                    INFO
                </button>
            </div>

            {/* Content Area */}
            <div className="viewer-content">
                {activeTab === 'LIVE' && renderLiveTab()}
                {activeTab === 'SCORECARD' && renderScorecardTab()}
                {activeTab === 'INFO' && renderInfoTab()}
                {activeTab === 'HUB' && renderHubTab()}
            </div>

            {/* Floating Fix Button (Subtle) */}
            <div style={{ position: 'fixed', bottom: '20px', right: '20px', opacity: 0.3 }}>
                <button
                    onClick={() => {
                        if (window.confirm("Refresh dashboard connection?")) {
                            window.location.reload();
                        }
                    }}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: '0.7rem', cursor: 'pointer' }}
                >
                    ⚙️ Reset
                </button>
            </div>
        </div>
    );
};
