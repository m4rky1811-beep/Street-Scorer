import React, { useState } from 'react';
import { MatchScorecard } from './MatchScorecard';

export const MatchesTab = ({ matches, getTeamName, onSelectMatch, activeMatchId, tournament }) => {
    const [subTab, setSubTab] = useState('LIVE'); // LIVE, UPCOMING, RESULTS
    const [viewMatchId, setViewMatchId] = useState(null);
    const [hasAutoSelected, setHasAutoSelected] = useState(false);

    // Auto-select match on initial load if activeMatchId is provided
    React.useEffect(() => {
        if (activeMatchId && !viewMatchId && !hasAutoSelected) {
            setViewMatchId(activeMatchId);
            setHasAutoSelected(true);

            // Set the appropriate sub-tab based on the active match status
            const match = matches.find(m => m.id === activeMatchId);
            if (match) {
                if (match.status === 'LIVE') setSubTab('LIVE');
                else if (match.status === 'COMPLETED') setSubTab('RESULTS');
                else setSubTab('UPCOMING');
            }
        }
    }, [activeMatchId, viewMatchId, hasAutoSelected, matches]);

    // If viewing a specific match detail
    if (viewMatchId) {
        const match = matches.find(m => m.id === viewMatchId);
        return (
            <div className="animate-in">
                <button
                    onClick={() => setViewMatchId(null)}
                    className="collapsible-header"
                    style={{ marginBottom: '20px', border: '1px solid var(--viewer-neon-teal)', color: 'var(--viewer-neon-teal)', background: 'rgba(27, 252, 194, 0.05)' }}
                >
                    <span>← BACK TO MATCHES</span>
                </button>
                <MatchScorecard activeMatch={match} getTeamName={getTeamName} tournament={tournament} />
            </div>
        );
    }

    const filteredMatches = matches.filter(m => {
        if (subTab === 'LIVE') return m.status === 'LIVE';
        if (subTab === 'UPCOMING') return (m.status === 'SCHEDULED' || m.status === 'UPCOMING') && (!m.innings || m.innings.length === 0);
        if (subTab === 'RESULTS') return m.status === 'COMPLETED';
        return false;
    });

    const sortedMatches = [...filteredMatches].sort((a, b) => {
        if (subTab === 'RESULTS') return new Date(b.date) - new Date(a.date);
        return new Date(a.date) - new Date(b.date);
    });

    return (
        <div className="animate-in">
            {/* 3-Way Filter */}
            <div className="viewer-subtabs">
                <button
                    onClick={() => setSubTab('LIVE')}
                    className={`viewer-subtab-btn ${subTab === 'LIVE' ? 'active' : ''}`}
                >
                    LIVE
                </button>
                <button
                    onClick={() => setSubTab('UPCOMING')}
                    className={`viewer-subtab-btn ${subTab === 'UPCOMING' ? 'active' : ''}`}
                >
                    UPCOMING
                </button>
                <button
                    onClick={() => setSubTab('RESULTS')}
                    className={`viewer-subtab-btn ${subTab === 'RESULTS' ? 'active' : ''}`}
                >
                    RESULTS
                </button>
            </div>

            {/* Match Cards */}
            <div style={{ display: 'grid', gap: '12px' }}>
                {sortedMatches.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px', color: 'var(--viewer-text-muted)', opacity: 0.5 }}>
                        No {subTab.toLowerCase()} matches found
                    </div>
                ) : (
                    sortedMatches.map(m => (
                        <div
                            key={m.id}
                            className={`viewer-card match-card ${activeMatchId === m.id ? 'active' : ''}`}
                            onClick={() => setViewMatchId(m.id)}
                            style={{ cursor: 'pointer' }}
                        >
                            <div className="match-venue">
                                {m.label && <span style={{ color: 'var(--viewer-neon-teal)', fontWeight: '800', marginRight: '8px' }}>{m.label.toUpperCase()}</span>}
                                {new Date(m.date).toLocaleDateString([], { month: 'short', day: 'numeric' })} | {m.time || '15:00'} | {m.venue || 'Stadium A'}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
                                    <div style={{ textAlign: 'center' }}>
                                        <div style={{ fontWeight: '700', fontSize: '1.1rem' }}>{getTeamName(m.teamA.id)}</div>
                                        {(m.status === 'LIVE' || m.status === 'COMPLETED') && (
                                            <div style={{ fontSize: '0.8rem', color: 'var(--viewer-neon-teal)', fontWeight: '700' }}>
                                                {m.innings?.[0]?.totalRuns ?? 0}/{m.innings?.[0]?.totalWickets ?? 0}
                                            </div>
                                        )}
                                    </div>
                                    <span style={{ fontSize: '0.7rem', color: 'var(--viewer-neon-teal)', fontWeight: '800' }}>VS</span>
                                    <div style={{ textAlign: 'center' }}>
                                        <div style={{ fontWeight: '700', fontSize: '1.1rem' }}>{getTeamName(m.teamB.id)}</div>
                                        {(m.status === 'LIVE' || m.status === 'COMPLETED') && (
                                            <div style={{ fontSize: '0.8rem', opacity: 0.5, fontWeight: '700' }}>
                                                {m.innings?.[1] ? `${m.innings[1].totalRuns}/${m.innings[1].totalWickets}` : '-/-'}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                {m.status === 'LIVE' && <div className="live-indicator" style={{ transform: 'scale(0.8)' }}>LIVE</div>}
                            </div>

                            {m.status === 'COMPLETED' && (m.result || m.matchResult) && (
                                <div style={{ fontSize: '0.75rem', color: 'var(--viewer-neon-teal)', marginTop: '8px', borderTop: '1px solid var(--viewer-glass-border)', paddingTop: '8px', fontWeight: '700', letterSpacing: '0.5px' }}>
                                    {m.result || m.matchResult}
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};
