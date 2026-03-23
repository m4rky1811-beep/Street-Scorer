import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { doc, onSnapshot, collection, query, where } from 'firebase/firestore';
import { EmptyState, Button } from '../components/Common';

// Viewer Components
import { ViewerNavigation } from '../components/viewer/ViewerNavigation';
import { MatchesTab } from '../components/viewer/MatchesTab';
import { TableTab } from '../components/viewer/TableTab';
import { StatsTab } from '../components/viewer/StatsTab';
import { InfoTab } from '../components/viewer/InfoTab';
import { commentaryService } from '../utils/commentaryService';

// Styles
import '../components/viewer/ViewerMode.css';

export const LiveViewer = ({ tournamentId, onHome }) => {
    const [tournament, setTournament] = useState(null);
    const [matches, setMatches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // View State
    const [selectedMatchId, setSelectedMatchId] = useState(null);
    const [activeTab, setActiveTab] = useState('MATCHES'); // Default to MATCHES to avoid blank screen
    const [commentaryEnabled, setCommentaryEnabled] = useState(false);

    // Refs for synchronization
    const lastBallTimestampRef = React.useRef(0);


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
                setError("Tournament not found.");
            }
            setLoading(false);
        }, (err) => {
            console.error("DEBUG: Firestore Tour Error:", err);
            setError(`Connection failed: ${err.message}`);
            setLoading(false);
        });

        // 2. Listen to Matches collection
        const matchesRef = collection(db, "matches");
        const q = query(
            matchesRef,
            where("tournamentId", "==", tournamentId),
            where("isPublic", "==", true)
        );
        const unsubMatches = onSnapshot(q, (querySnap) => {
            const matchesData = [];
            querySnap.forEach((doc) => {
                matchesData.push({ id: doc.id, ...doc.data() });
            });
            setMatches(matchesData);
        });

        return () => {
            unsubTour();
            unsubMatches();
        };
    }, [tournamentId]);

    // Merge fixtures from tournament with live matches from collection
    const mergedMatches = useMemo(() => {
        if (!tournament) return matches;

        const fixtures = tournament.fixtures || [];
        const combined = [...matches];

        fixtures.forEach(fixture => {
            const matchExists = matches.find(m => m.fixtureId === fixture.id);
            if (!matchExists) {
                // Create a virtual match object from fixture for display
                combined.push({
                    id: fixture.id,
                    fixtureId: fixture.id,
                    teamA: { id: fixture.team1Id },
                    teamB: { id: fixture.team2Id },
                    status: 'SCHEDULED',
                    stage: fixture.stage,
                    venue: fixture.venue || tournament.venue,
                    // eslint-disable-next-line react-hooks/purity
                    date: fixture.date || tournament.date || Date.now(),
                    label: fixture.label
                });
            }
        });

        return combined;
    }, [matches, tournament]);

    useEffect(() => {
        if (mergedMatches.length > 0 && !selectedMatchId) {
            // Priority 1: LIVE Match
            const liveMatch = mergedMatches.find(m => m.status === 'LIVE');
            if (liveMatch) {
                setSelectedMatchId(liveMatch.id);
            } else {
                // Priority 2: Closest Upcoming Match
                const scheduled = [...mergedMatches]
                    .filter(m => m.status === 'SCHEDULED' || m.status === 'UPCOMING')
                    .sort((a, b) => new Date(a.date) - new Date(b.date));

                if (scheduled.length > 0) {
                    setSelectedMatchId(scheduled[0].id);
                } else {
                    // Priority 3: Latest Completed Match
                    const completed = [...mergedMatches]
                        .filter(m => m.status === 'COMPLETED')
                        .sort((a, b) => new Date(b.date) - new Date(a.date));
                    if (completed.length > 0) setSelectedMatchId(completed[0].id);
                }
            }
        }
    }, [mergedMatches, selectedMatchId]);

    useEffect(() => {
        commentaryService.setEnabled(commentaryEnabled);
    }, [commentaryEnabled]);

    useEffect(() => {
        if (!commentaryEnabled || !selectedMatchId || mergedMatches.length === 0) return;

        const currentMatch = mergedMatches.find(m => m.id === selectedMatchId);
        if (!currentMatch || currentMatch.status !== 'LIVE') return;

        const lastInnings = currentMatch.innings?.[currentMatch.currentInningsIndex ?? 0];
        if (!lastInnings || !lastInnings.balls || lastInnings.balls.length === 0) return;

        const lastBall = lastInnings.balls[lastInnings.balls.length - 1];
        
        // Only trigger if it's a new ball and not a repeat
        if (lastBall.timestamp > lastBallTimestampRef.current) {
            lastBallTimestampRef.current = lastBall.timestamp;
            
            // Sync Delay: wait 1000ms before speaking to allow UI to update and feel natural
            setTimeout(() => {
                commentaryService.speakMatchUpdate(currentMatch);
            }, 1000);
        }
    }, [mergedMatches, selectedMatchId, commentaryEnabled]);

    if (loading) return (
        <div style={{ background: '#050a0e', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div className="loading-spinner" style={{ width: '40px', height: '40px', border: '4px solid rgba(45, 243, 189, 0.1)', borderTopColor: '#2df3bd', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
        </div>
    );

    if (error) return (
        <div style={{ background: '#050a0e', minHeight: '100vh', padding: '20px' }}>
            <EmptyState icon="🚫" title="Oops!" description={error}>
                <Button onClick={onHome}>Go Home</Button>
            </EmptyState>
        </div>
    );

    const getTeamName = (id) => (tournament?.teams || []).find(t => t.id === id)?.name || 'Unknown Team';

    return (
        <div className="viewer-body">
            <div style={{ maxWidth: '600px', margin: '0 auto', padding: '10px 20px' }}>
                {/* Header with Back to Home */}
                <header style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '20px',
                    padding: '10px 0',
                    borderBottom: '1px solid var(--viewer-glass-border)'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                            onClick={onHome}
                            style={{
                                background: 'rgba(100, 100, 100, 0.1)',
                                border: '1px solid rgba(255,255,255,0.1)',
                                color: 'white',
                                padding: '6px 10px',
                                borderRadius: '8px',
                                fontSize: '0.75rem',
                                fontWeight: '700',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '5px',
                                transition: 'all 0.3s ease'
                            }}
                            className="viewer-back-btn"
                        >
                            <span>🏠</span>
                        </button>

                        <button
                            onClick={() => setCommentaryEnabled(!commentaryEnabled)}
                            style={{
                                background: commentaryEnabled ? 'rgba(27, 252, 194, 0.15)' : 'rgba(255,255,255,0.05)',
                                border: `1px solid ${commentaryEnabled ? 'var(--viewer-neon-teal)' : 'rgba(255,255,255,0.1)'}`,
                                color: commentaryEnabled ? 'var(--viewer-neon-teal)' : 'var(--viewer-text-muted)',
                                padding: '6px 12px',
                                borderRadius: '8px',
                                fontSize: '0.75rem',
                                fontWeight: '800',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                transition: 'all 0.3s ease',
                                boxShadow: commentaryEnabled ? '0 0 10px rgba(27, 252, 194, 0.2)' : 'none'
                            }}
                        >
                            <span>{commentaryEnabled ? '🔊' : '🔈'}</span>
                            <span style={{ fontSize: '0.65rem' }}>{commentaryEnabled ? 'COMMENTARY ON' : 'COMMENTARY OFF'}</span>
                        </button>
                    </div>

                    <div style={{ fontSize: '0.7rem', color: 'var(--viewer-neon-teal)', fontWeight: '800', letterSpacing: '2px', opacity: 0.8 }}>
                        STREET SCORER
                    </div>
                </header>

                {/* Content Area */}
                <div style={{ marginBottom: '80px' }}>
                    {activeTab === 'MATCHES' && (
                        <MatchesTab
                            matches={mergedMatches}
                            getTeamName={getTeamName}
                            onSelectMatch={(id) => { setSelectedMatchId(id); }}
                            activeMatchId={selectedMatchId}
                            tournament={tournament}
                        />
                    )}
                    {activeTab === 'TABLE' && (
                        <TableTab
                            matches={mergedMatches}
                            tournament={tournament}
                        />
                    )}
                    {activeTab === 'STATS' && (
                        <StatsTab
                            matches={mergedMatches}
                            tournament={tournament}
                        />
                    )}
                    {activeTab === 'INFO' && (
                        <InfoTab
                            tournament={tournament}
                        />
                    )}
                </div>

                {/* Bottom Navigation */}
                <ViewerNavigation activeTab={activeTab} onTabChange={setActiveTab} />
            </div>
        </div>
    );
};
