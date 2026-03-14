import React from 'react';
import { Card, Button } from '../components/Common';
import { calculateMatchAward } from '../utils/tournamentUtils';

export const MatchSummary = ({ match, onHome, onNewMatch, onViewScorecard, onDownloadScorecard, onBack, onBackToTournament }) => {
    const summaryRef = React.useRef(null);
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
    const playerOfTheMatch = calculateMatchAward(match);

    return (
        <div ref={summaryRef} className="match-summary" style={{ animation: 'fadeIn 0.8s ease-out', paddingBottom: '2rem' }}>
            {onBack && (
                <Button variant="secondary" onClick={onBack} style={{ width: 'auto', marginBottom: '1rem', padding: '8px 15px', fontSize: '0.8rem' }} data-html2canvas-ignore>
                    ← Back to History
                </Button>
            )}
            <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
                <div style={{ display: 'inline-block', padding: '8px 20px', background: 'rgba(255,215,0,0.1)', borderRadius: '30px', border: '1px solid rgba(255,215,0,0.3)', color: 'gold', fontSize: '0.8rem', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '2px', marginBottom: '1rem' }}>
                    Match Completed
                </div>
                <h1 style={{
                    fontSize: '3rem',
                    background: 'linear-gradient(135deg, #fff 0%, var(--primary) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    marginBottom: '0.5rem',
                    lineHeight: '1.1',
                    letterSpacing: '-1px',
                    fontWeight: 900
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

            {playerOfTheMatch && (
                <Card style={{
                    marginBottom: '1.8rem',
                    padding: '18px 20px',
                    border: '1px solid rgba(255, 215, 0, 0.25)',
                    background: 'linear-gradient(135deg, rgba(255,215,0,0.14), rgba(255,255,255,0.03))'
                }}>
                    <div style={{ fontSize: '0.72rem', color: 'gold', textTransform: 'uppercase', letterSpacing: '2px', fontWeight: 800, marginBottom: '8px' }}>
                        Player of the Match
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                        <div>
                            <h3 style={{ margin: 0, fontSize: '1.3rem' }}>{playerOfTheMatch.name}</h3>
                            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                                {playerOfTheMatch.teamName || 'Match Performer'}
                            </p>
                        </div>
                        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                            <div style={{ textAlign: 'center' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Runs</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>{playerOfTheMatch.runs}</div>
                            </div>
                            <div style={{ textAlign: 'center' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Wickets</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>{playerOfTheMatch.wickets}</div>
                            </div>
                            <div style={{ textAlign: 'center' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Impact</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'gold' }}>{playerOfTheMatch.mvpScore}</div>
                            </div>
                        </div>
                    </div>
                </Card>
            )}

            <div style={{ display: 'grid', gap: '1.2rem', marginBottom: '2.5rem' }}>
                {match.innings.map((inn, idx) => {
                    const team = inn.battingTeamId === match.teamA.id ? match.teamA : match.teamB;
                    return (
                        <div key={idx}
                            onClick={() => onViewScorecard && onViewScorecard(team.id)}
                            className="glass-card"
                            style={{
                                padding: '20px 25px',
                                position: 'relative',
                                overflow: 'hidden',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                cursor: 'pointer',
                                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                border: '1px solid var(--glass-border)',
                                borderLeft: `5px solid ${idx === 0 ? 'var(--primary)' : 'var(--accent)'}`
                            }}
                            onMouseOver={(e) => { e.currentTarget.style.transform = 'translateY(-4px) scale(1.02)'; e.currentTarget.style.boxShadow = '0 10px 30px rgba(0,0,0,0.3)'; }}
                            onMouseOut={(e) => { e.currentTarget.style.transform = 'translateY(0) scale(1)'; e.currentTarget.style.boxShadow = 'none'; }}
                        >
                            <div>
                                <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '6px', fontWeight: 600 }}>
                                    {idx === 0 ? 'First Innings' : 'Second Innings'}
                                </p>
                                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '900', letterSpacing: '-0.5px' }}>{team.name}</h3>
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

    async function handleShareGraphic() {
        if (!summaryRef.current) return;
        setIsGenerating(true);
        try {
            // Short delay to ensure rendering is complete
            await new Promise(resolve => setTimeout(resolve, 100));
            const dataUrl = await htmlToImage.toPng(summaryRef.current, {
                quality: 1,
                pixelRatio: 2,
                backgroundColor: '#0a0a0c', // Dark background
                style: {
                    padding: '20px',
                    borderRadius: '0'
                }
            });
            const link = document.createElement('a');
            link.download = `Match_Summary_${match.teamA.name}_vs_${match.teamB.name}.png`;
            link.href = dataUrl;
            link.click();
        } catch (err) {
            console.error('Failed to generate match graphic:', err);
            alert('Failed to generate match graphic. Please try again.');
        } finally {
            setIsGenerating(false);
        }
    }
};
