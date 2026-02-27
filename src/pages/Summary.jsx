import React from 'react';
import { Card, Button } from '../components/Common';

export const MatchSummary = ({ match, onHome, onNewMatch, onViewScorecard, onDownloadScorecard, onBack, onBackToTournament }) => {
    if (!match || !match.teamA || !match.teamB) {
        return (
            <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
                <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>⚠️</div>
                <h3 style={{ color: 'var(--text-secondary)' }}>Invalid match data.</h3>
                {onBackToTournament && (
                    <Button
                        variant="secondary"
                        onClick={onBackToTournament}
                        style={{ marginTop: '1.5rem', width: 'auto', marginBottom: '1rem' }}
                    >
                        🏆 Back to Tournament
                    </Button>
                )}
                {onBack && (
                    <Button variant="secondary" onClick={onBack} style={{ marginTop: '1.5rem', width: 'auto' }}>
                        ← Back to History
                    </Button>
                )}
            </div>
        );
    }

    const tossWinner = match.tossWinnerTeamId === match.teamA.id ? match.teamA : match.teamB;

    return (
        <div className="match-summary" style={{ animation: 'fadeIn 0.6s ease-out' }}>
            {onBack && (
                <Button variant="secondary" onClick={onBack} style={{ width: 'auto', marginBottom: '1rem', padding: '8px 15px', fontSize: '0.8rem' }}>
                    ← Back to History
                </Button>
            )}
            <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
                <div style={{ display: 'inline-block', padding: '8px 20px', background: 'rgba(255,215,0,0.1)', borderRadius: '30px', border: '1px solid rgba(255,215,0,0.3)', color: 'gold', fontSize: '0.8rem', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '2px', marginBottom: '1rem' }}>
                    Match Completed
                </div>
                <h1 style={{
                    fontSize: '2.5rem',
                    background: 'linear-gradient(45deg, var(--primary), var(--accent))',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    marginBottom: '0.5rem',
                    lineHeight: '1.2'
                }}>
                    {match.result}
                </h1>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    {match.venue} • {new Date(match.date).toLocaleDateString()}
                </p>
                {match.tossWinnerTeamId && (
                    <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                        Toss: {tossWinner.name} won and chose to {match.tossDecision}
                    </p>
                )}
            </div>

            <div style={{ display: 'grid', gap: '1.2rem', marginBottom: '2.5rem' }}>
                {match.innings.map((inn, idx) => {
                    const team = inn.battingTeamId === match.teamA.id ? match.teamA : match.teamB;
                    return (
                        <div key={idx}
                            onClick={() => onViewScorecard && onViewScorecard(team.id)}
                            style={{
                                background: 'rgba(255,255,255,0.02)',
                                borderRadius: '12px',
                                padding: '15px 20px',
                                border: '1px solid var(--glass-border)',
                                position: 'relative',
                                overflow: 'hidden',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                cursor: 'pointer',
                                transition: 'transform 0.2s, background 0.2s'
                            }}
                            onMouseOver={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; e.currentTarget.style.transform = 'scale(1.02)'; }}
                            onMouseOut={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.02)'; e.currentTarget.style.transform = 'scale(1)'; }}
                        >
                            <div style={{
                                position: 'absolute',
                                left: 0,
                                top: 0,
                                bottom: 0,
                                width: '4px',
                                background: idx === 0 ? 'var(--primary)' : 'var(--accent)'
                            }} />
                            <div>
                                <p style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '4px' }}>
                                    {idx === 0 ? 'First Innings' : 'Second Innings'}
                                </p>
                                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800' }}>{team.name}</h3>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: '1.6rem', fontWeight: '900', color: 'white' }}>
                                    {inn.totalRuns}<span style={{ color: 'var(--accent)', fontSize: '1.1rem' }}>/{inn.totalWickets}</span>
                                </div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600' }}>
                                    {Math.floor(inn.totalBalls / 6)}.{inn.totalBalls % 6} Overs
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            <div style={{ display: 'grid', gap: '1rem' }}>
                {onBackToTournament && (
                    <Button
                        onClick={onBackToTournament}
                        style={{ padding: '1.2rem', fontSize: '1.1rem', background: 'var(--primary)', border: 'none' }}
                    >
                        🏆 Back to Tournament
                    </Button>
                )}
                <Button
                    onClick={onDownloadScorecard}
                    style={{ padding: '1.2rem', fontSize: '1.1rem', background: 'var(--success)', border: 'none' }}
                >
                    📥 Download Scorecard (PDF)
                </Button>
                <Button onClick={onNewMatch} style={{ padding: '1.2rem', fontSize: '1.1rem' }}>
                    Start New Match
                </Button>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <Button variant="secondary" onClick={onViewScorecard}>
                        View Scorecard
                    </Button>
                    <Button variant="secondary" onClick={onHome}>
                        Main Menu
                    </Button>
                </div>
            </div>
        </div>
    );
};
