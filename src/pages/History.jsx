import React, { useState, useEffect } from 'react';
import { matchesDB } from '../utils/db';
import { Card, Button, EmptyState } from '../components/Common';

export const History = ({ onSelectMatch }) => {
    const [matches, setMatches] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchMatches();
    }, []);

    const fetchMatches = async () => {
        try {
            const allMatches = await matchesDB.getAll();
            const completedMatches = allMatches
                .filter(m => m.status === 'COMPLETED')
                .sort((a, b) => new Date(b.date) - new Date(a.date));
            setMatches(completedMatches);
        } catch (error) {
            console.error("Failed to fetch matches:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteMatch = async (e, matchId) => {
        e.stopPropagation(); // Prevent card click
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


    if (loading) {
        return <div style={{ textAlign: 'center', padding: '2rem' }}>Loading Match History...</div>;
    }

    if (matches.length === 0) {
        return (
            <EmptyState
                icon="History"
                title="No completed matches yet."
                description="Once you finish a match, it will appear here."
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
                background: 'linear-gradient(135deg, #fff 0%, var(--primary) 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                letterSpacing: '-1px'
            }}>
                Match History
            </h2>
            <div style={{ display: 'grid', gap: '1.5rem' }}>
                {matches.map(match => (
                    <div key={match.id} className="history-item glass-card"
                        style={{
                            cursor: 'pointer',
                            transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                            padding: '24px',
                            borderLeft: '4px solid var(--primary)'
                        }}
                        onMouseOver={(e) => { e.currentTarget.style.transform = 'translateY(-5px) scale(1.02)'; e.currentTarget.style.boxShadow = '0 15px 35px rgba(0,0,0,0.4)'; }}
                        onMouseOut={(e) => { e.currentTarget.style.transform = 'translateY(0) scale(1)'; e.currentTarget.style.boxShadow = 'none'; }}
                    >
                        <div onClick={() => onSelectMatch(match)} style={{ position: 'relative' }}>
                            <button
                                onClick={(e) => handleDeleteMatch(e, match.id)}
                                style={{
                                    position: 'absolute',
                                    top: '-5px',
                                    right: '-5px',
                                    background: 'rgba(239, 68, 68, 0.1)',
                                    border: '1px solid rgba(239, 68, 68, 0.2)',
                                    color: 'var(--error)',
                                    borderRadius: '50%',
                                    width: '30px',
                                    height: '30px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '0.9rem',
                                    zIndex: 2,
                                    cursor: 'pointer'
                                }}
                                title="Delete Match"
                            >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M3 6h18"></path>
                                    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
                                    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
                                </svg>
                            </button>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', paddingRight: '25px' }}>
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '1px' }}>
                                    {new Date(match.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                                </span>
                                <span style={{ fontSize: '0.7rem', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                                    {match.oversPerInnings} Overs
                                </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.2rem' }}>
                                <div
                                    style={{ flex: 1, textAlign: 'right', cursor: 'pointer', transition: 'opacity 0.2s' }}
                                    onClick={(e) => { e.stopPropagation(); onSelectMatch(match, match.teamA?.id); }}
                                    onMouseOver={(e) => e.currentTarget.style.opacity = '0.7'}
                                    onMouseOut={(e) => e.currentTarget.style.opacity = '1'}
                                >
                                    <h4 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>{match.teamA?.name || 'Unknown'}</h4>
                                </div>
                                <div style={{ color: 'var(--text-secondary)', fontSize: '0.7rem', fontWeight: 900, opacity: 0.5, letterSpacing: '2px' }}>VS</div>
                                <div
                                    style={{ flex: 1, cursor: 'pointer', transition: 'opacity 0.2s' }}
                                    onClick={(e) => { e.stopPropagation(); onSelectMatch(match, match.teamB?.id); }}
                                    onMouseOver={(e) => e.currentTarget.style.opacity = '0.7'}
                                    onMouseOut={(e) => e.currentTarget.style.opacity = '1'}
                                >
                                    <h4 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>{match.teamB?.name || 'Unknown'}</h4>
                                </div>
                            </div>
                            <div style={{
                                textAlign: 'center',
                                padding: '10px',
                                background: 'rgba(255, 255, 255, 0.03)',
                                borderRadius: '10px',
                                color: 'var(--primary)',
                                fontWeight: '700',
                                fontSize: '0.85rem',
                                border: '1px solid var(--glass-border)'
                            }}>
                                {match.result}
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div >
    );
};
