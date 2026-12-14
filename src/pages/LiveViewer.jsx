import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { doc, onSnapshot, collection, query, where } from 'firebase/firestore';
import { EmptyState, Button, StreetScorerLogoMark } from '../components/Common';

// Viewer Components
import { ViewerNavigation } from '../components/viewer/ViewerNavigation';
import { MatchesTab } from '../components/viewer/MatchesTab';
import { MatchScorecard } from '../components/viewer/MatchScorecard';
import { TableTab } from '../components/viewer/TableTab';
import { StatsTab } from '../components/viewer/StatsTab';
import { InfoTab } from '../components/viewer/InfoTab';
import { commentaryService } from '../utils/commentaryService';

// Styles
import '../components/viewer/ViewerMode.css';

const VIEWER_PRESENTATION_DELAY_MS = 2000;

export const LiveViewer = ({ tournamentId, matchId = null, initialMatchId = null, onHome, backLabel = 'Home', embedded = false }) => {
    const [tournament, setTournament] = useState(null);
    const [matches, setMatches] = useState([]);
    const [standaloneMatch, setStandaloneMatch] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // View State
    const [selectedMatchId, setSelectedMatchId] = useState(initialMatchId || null);
    const [activeTab, setActiveTab] = useState('MATCHES'); // Default to MATCHES to avoid blank screen
    const [commentaryEnabled, setCommentaryEnabled] = useState(false);

    // Refs for synchronization and 3-second viewer presentation queue
    const lastBallTimestampRef = React.useRef(0);
    const presentationQueueRef = React.useRef([]);
    const presentationTimerRef = React.useRef(null);
    const subscriptionEpochRef = React.useRef(0);
    const lastQueuedSignatureRef = React.useRef(null);

    useEffect(() => {
        setSelectedMatchId(initialMatchId || null);
    }, [initialMatchId]);

    useEffect(() => {
        const epoch = ++subscriptionEpochRef.current;
        let hasInitialSnapshot = false;
        lastQueuedSignatureRef.current = null;
        presentationQueueRef.current = [];
        if (presentationTimerRef.current) {
            clearTimeout(presentationTimerRef.current);
            presentationTimerRef.current = null;
        }

        const clearPresentationQueue = () => {
            subscriptionEpochRef.current += 1;
            if (presentationTimerRef.current) {
                clearTimeout(presentationTimerRef.current);
                presentationTimerRef.current = null;
            }
            presentationQueueRef.current = [];
            lastQueuedSignatureRef.current = null;
            lastBallTimestampRef.current = 0;
        };

        const flushPresentationQueue = () => {
            presentationTimerRef.current = null;
            if (subscriptionEpochRef.current !== epoch) return;

            const now = Date.now();
            let nextToApply = null;
            while (presentationQueueRef.current.length > 0 && presentationQueueRef.current[0].readyAt <= now) {
                nextToApply = presentationQueueRef.current.shift();
            }

            if (nextToApply) {
                if (nextToApply.isStandalone) {
                    setStandaloneMatch(nextToApply.standaloneMatch);
                }
                setMatches(nextToApply.matches);
                setError(null);
            }

            if (presentationQueueRef.current.length > 0 && subscriptionEpochRef.current === epoch) {
                const waitMs = Math.max(0, presentationQueueRef.current[0].readyAt - Date.now());
                presentationTimerRef.current = setTimeout(flushPresentationQueue, waitMs);
            }
        };

        const enqueueOrApplyMatchSnapshot = ({ matchesPayload, standalonePayload = null, isStandalone = false }) => {
            if (subscriptionEpochRef.current !== epoch) return;

            const signature = JSON.stringify(isStandalone ? standalonePayload : matchesPayload);
            if (signature === lastQueuedSignatureRef.current) {
                return;
            }
            lastQueuedSignatureRef.current = signature;

            if (!hasInitialSnapshot) {
                hasInitialSnapshot = true;
                if (isStandalone) {
                    setStandaloneMatch(standalonePayload);
                }
                setMatches(matchesPayload);
                setError(null);
                return;
            }

            presentationQueueRef.current.push({
                isStandalone,
                standaloneMatch: standalonePayload,
                matches: matchesPayload,
                readyAt: Date.now() + VIEWER_PRESENTATION_DELAY_MS
            });

            if (!presentationTimerRef.current) {
                presentationTimerRef.current = setTimeout(flushPresentationQueue, VIEWER_PRESENTATION_DELAY_MS);
            }
        };

        if (!tournamentId && matchId) {
            setLoading(true);
            const matchRef = doc(db, "matches", matchId);
            const unsubMatch = onSnapshot(matchRef, (docSnap) => {
                if (docSnap.exists()) {
                    const data = { id: docSnap.id, ...docSnap.data() };
                    enqueueOrApplyMatchSnapshot({
                        isStandalone: true,
                        standalonePayload: data,
                        matchesPayload: [data]
                    });
                } else {
                    setError("Match not found.");
                }
                setLoading(false);
            }, (err) => {
                console.error("DEBUG: Firestore Match Error:", err);
                setError(`Connection failed: ${err.message}`);
                setLoading(false);
            });
            return () => {
                unsubMatch();
                clearPresentationQueue();
            };
        }

        if (!tournamentId) {
            setError("Invalid Tournament link.");
            setLoading(false);
            return () => clearPresentationQueue();
        }

        setLoading(true);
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
            querySnap.forEach((docItem) => {
                matchesData.push({ id: docItem.id, ...docItem.data() });
            });
            enqueueOrApplyMatchSnapshot({
                isStandalone: false,
                matchesPayload: matchesData
            });
        }, (err) => {
            console.error("DEBUG: Firestore Matches Error:", err);
            setError("Unable to load match updates right now. Please try again.");
            setLoading(false);
        });

        return () => {
            unsubTour();
            unsubMatches();
            clearPresentationQueue();
        };
    }, [tournamentId, matchId]);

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
                    date: fixture.date || tournament.date || tournament.startDate || tournament.createdAt || 0,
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

    const isStandaloneMatch = !tournamentId && Boolean(matchId);
    const activeCommentaryMatch = isStandaloneMatch
        ? standaloneMatch
        : mergedMatches.find(m => m.id === selectedMatchId) || mergedMatches.find(m => m.status === 'LIVE');

    useEffect(() => {
        if (!commentaryEnabled || !activeCommentaryMatch) return;

        const currentMatch = activeCommentaryMatch;
        if (!currentMatch || currentMatch.status !== 'LIVE') return;

        const lastInnings = currentMatch.innings?.[currentMatch.currentInningsIndex ?? 0];
        if (!lastInnings || !lastInnings.balls || lastInnings.balls.length === 0) return;

        const lastBall = lastInnings.balls[lastInnings.balls.length - 1];
        
        // Only trigger if it's a new ball and not a repeat
        if (lastBall.timestamp > lastBallTimestampRef.current) {
            lastBallTimestampRef.current = lastBall.timestamp;
            commentaryService.speakMatchUpdate(currentMatch);
        }
    }, [activeCommentaryMatch, commentaryEnabled]);

    if (loading) return (
        <div className={embedded ? 'lv2-loading-inline' : 'lv2-standalone lv2-loading-shell'}>
            <div className="lv2-spinner" />
        </div>
    );

    if (error) return (
        <div className={embedded ? 'lv2-page' : 'lv2-standalone lv2-error-shell'}>
            <EmptyState icon="🚫" title="Unable to Load Match" description={error}>
                <Button onClick={onHome}>Go Back</Button>
            </EmptyState>
        </div>
    );

    const getTeamName = (id) => {
        if (standaloneMatch) {
            if (standaloneMatch.teamA?.id === id) return standaloneMatch.teamA.name || 'Team A';
            if (standaloneMatch.teamB?.id === id) return standaloneMatch.teamB.name || 'Team B';
        }
        return (tournament?.teams || []).find(t => t.id === id)?.name || 'Unknown Team';
    };

    const content = (
        <div className={`lv2-page ${isStandaloneMatch ? 'is-standalone' : ''}`}>
            <div className="lv2-action-bar">
                <button
                    type="button"
                    onClick={onHome}
                    className="lv2-back-btn"
                >
                    <span aria-hidden="true">←</span>
                    <span>{backLabel}</span>
                </button>

                <button
                    type="button"
                    onClick={() => setCommentaryEnabled(!commentaryEnabled)}
                    className={`lv2-audio-btn ${commentaryEnabled ? 'active' : ''}`}
                    aria-pressed={commentaryEnabled}
                >
                    <span aria-hidden="true">{commentaryEnabled ? '🔊' : '🔈'}</span>
                    <span>{commentaryEnabled ? 'Audio On' : 'Audio Off'}</span>
                </button>
            </div>

            {embedded && !isStandaloneMatch && !selectedMatchId && (
                <div className="scheduled-match-tabs lv2-embedded-tabs" role="tablist" aria-label="Tournament viewer sections">
                    {[
                        ['MATCHES', 'Matches'],
                        ['TABLE', 'Table'],
                        ['STATS', 'Stats'],
                        ['INFO', 'Info']
                    ].map(([tabId, label]) => (
                        <button
                            key={tabId}
                            type="button"
                            role="tab"
                            aria-selected={activeTab === tabId}
                            className={activeTab === tabId ? 'active' : ''}
                            onClick={() => setActiveTab(tabId)}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            )}

            <div className="lv2-content">
                {isStandaloneMatch ? (
                    <MatchScorecard
                        activeMatch={standaloneMatch}
                        getTeamName={getTeamName}
                        tournament={null}
                    />
                ) : (
                    <>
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
                    </>
                )}
            </div>
        </div>
    );

    if (embedded) {
        return content;
    }

    return (
        <div className={`lv2-standalone ${isStandaloneMatch ? 'is-standalone' : ''}`}>
            <header className="main-header lv2-standalone-header">
                <div className="logo" onClick={onHome} style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <StreetScorerLogoMark size={22} />
                    <span className="logo-street">Street</span>
                    <span className="logo-scorer">Scorer</span>
                    <span className="lv2-brand-live">LIVE</span>
                </div>
                <button type="button" className="lv2-header-home-btn" onClick={onHome}>
                    Home
                </button>
            </header>

            <div className="lv2-standalone-container">
                {content}
            </div>

            {!isStandaloneMatch && (
                <ViewerNavigation activeTab={activeTab} onTabChange={setActiveTab} />
            )}
        </div>
    );
};
