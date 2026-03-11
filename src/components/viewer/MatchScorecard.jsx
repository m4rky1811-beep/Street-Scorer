import React, { useState } from 'react';

const CollapsibleSection = ({ title, children, defaultOpen = false, isLive = false }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className="collapsible-section">
            <button
                className={`collapsible-header ${isOpen ? 'active' : ''}`}
                onClick={() => setIsOpen(!isOpen)}
                style={isLive ? { borderColor: 'var(--viewer-neon-teal)', boxShadow: '0 0 10px rgba(27, 252, 194, 0.2)' } : {}}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{title}</span>
                    {isLive && <span className="live-badge" style={{ fontSize: '0.6rem', background: 'var(--viewer-neon-teal)', color: '#000', padding: '2px 6px', borderRadius: '4px', fontWeight: '900' }}>LIVE INNINGS</span>}
                </div>
                <span className="collapsible-icon">▼</span>
            </button>
            {isOpen && (
                <div className="collapsible-content">
                    {children}
                </div>
            )}
        </div>
    );
};

export const MatchScorecard = ({ activeMatch, getTeamName, tournament }) => {
    if (!activeMatch) return null;

    const getTeam = (teamObj) => {
        if (Array.isArray(teamObj)) return teamObj[0] || {};
        return teamObj || {};
    };

    const teamA = getTeam(activeMatch.teamA);
    const teamB = getTeam(activeMatch.teamB);

    const isCompleted = activeMatch.status === 'COMPLETED';
    const currentInnIndex = activeMatch.currentInningsIndex ?? (isCompleted ? 1 : 0);

    const renderInnings = (innIndex) => {
        const inn = activeMatch.innings?.[innIndex];
        const isLiveInnings = !isCompleted && currentInnIndex === innIndex;
        const teamName = innIndex === 0 ? getTeamName(teamA.id) : getTeamName(teamB.id);

        if (!inn) {
            if (innIndex === 1) {
                return (
                    <div className="viewer-card" style={{ textAlign: 'center', padding: '30px', opacity: 0.6, borderStyle: 'dashed' }}>
                        <div style={{ fontSize: '1.5rem', marginBottom: '8px' }}>⏳</div>
                        <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--viewer-text-muted)' }}>
                            Second innings yet to begin
                        </div>
                    </div>
                );
            }
            return null;
        }

        const overStr = `${Math.floor(inn.totalBalls / 6)}.${inn.totalBalls % 6}`;
        const crr = (inn.totalRuns / (inn.totalBalls / 6 || 1)).toFixed(2);

        return (
            <CollapsibleSection title={`${teamName.toUpperCase()} INNINGS - ${inn.totalRuns}/${inn.totalWickets} (${overStr})`} defaultOpen={isLiveInnings || (isCompleted && innIndex === 1)} isLive={isLiveInnings}>
                <div className="scorecard-scroll">
                    <table className="scorecard-table">
                        <thead>
                            <tr>
                                <th>BATSMAN</th>
                                <th className="num">R</th>
                                <th className="num">B</th>
                                <th className="num">4s</th>
                                <th className="num">6s</th>
                                <th className="num">SR</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(inn.battingStats || []).map(p => (
                                <tr key={p.id}>
                                    <td>
                                        <div style={{ fontWeight: '700' }}>{p.name} {(isLiveInnings && (p.id === inn.strikerId || p.id === inn.nonStrikerId)) && '*'}</div>
                                        <div className="status-text">{p.outType || ((isLiveInnings && (p.id === inn.strikerId || p.id === inn.nonStrikerId)) ? 'batting' : 'yet to bat')}</div>
                                    </td>
                                    <td className="num highlight">{p.runs}</td>
                                    <td className="num muted">{p.balls}</td>
                                    <td className="num">{p.fours}</td>
                                    <td className="num">{p.sixes}</td>
                                    <td className="num muted">{(p.runs / (p.balls / 100 || 1)).toFixed(1)}</td>
                                </tr>
                            ))}
                            <tr className="total-row">
                                <td colSpan="5" style={{ textAlign: 'right', fontWeight: '700', color: 'var(--viewer-text-muted)' }}>EXTRAS</td>
                                <td className="num highlight">{inn.extras?.total || 0}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <div className="scorecard-scroll" style={{ marginTop: '20px' }}>
                    <table className="scorecard-table">
                        <thead>
                            <tr>
                                <th>BOWLER</th>
                                <th className="num">O</th>
                                <th className="num">M</th>
                                <th className="num">R</th>
                                <th className="num">W</th>
                                <th className="num">ECO</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(inn.bowlingStats || []).map(p => (
                                <tr key={p.id}>
                                    <td style={{ fontWeight: '700' }}>{p.name} {(isLiveInnings && p.id === inn.currentBowlerId) && '●'}</td>
                                    <td className="num">{p.overs}</td>
                                    <td className="num">{p.maidens || 0}</td>
                                    <td className="num highlight">{p.runs}</td>
                                    <td className="num highlight" style={{ color: 'var(--viewer-neon-red)' }}>{p.wickets}</td>
                                    <td className="num muted">{(p.runs / (p.overs || 1)).toFixed(2)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {isLiveInnings && (
                    <>
                        <div className="partnership-container" style={{ marginTop: '20px' }}>
                            <div className="partnership-label">Current Partnership: <span>{inn.currentPartnership?.runs ?? 0} ({inn.currentPartnership?.balls ?? 0})</span></div>
                            <div className="progress-track" style={{ marginBottom: '10px' }}>
                                <div className="progress-fill" style={{ width: `${Math.min(100, ((inn.currentPartnership?.runs ?? 0) / 100) * 100)}%` }}></div>
                            </div>
                        </div>
                        <div className="scorecard-title" style={{ fontSize: '0.7rem', opacity: 0.6, marginTop: '20px' }}>RECENT BALLS</div>
                        <div className="ball-timeline">
                            {inn.balls?.slice(-12).map((ball, idx) => {
                                let ballClass = "ball-item";
                                let label = ball.runs;
                                if (ball.isWicket) { ballClass += " ball-w"; label = "W"; }
                                else if (ball.runs === 6) ballClass += " ball-6";
                                else if (ball.runs === 4) ballClass += " ball-4";
                                else if (ball.extraType && ball.extraType !== 'NONE') label = `${ball.runs}${ball.extraType.toLowerCase().charAt(0)}`;
                                return <div key={idx} className={ballClass}>{label}</div>;
                            })}
                        </div>
                    </>
                )}

                {inn.fallOfWickets?.length > 0 && (
                    <div style={{ marginTop: '20px' }}>
                        <div className="scorecard-title" style={{ fontSize: '0.7rem', opacity: 0.6 }}>FALL OF WICKETS</div>
                        <div className="fow-container">
                            {inn.fallOfWickets.map((fow, idx) => (
                                <div key={idx} className="fow-item">
                                    <span>{fow.score}/{fow.wicketNumber}</span>({fow.over}) - {fow.batsmanName}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </CollapsibleSection>
        );
    };

    const currentInn = activeMatch.innings?.[currentInnIndex] || { totalRuns: 0, totalWickets: 0, totalBalls: 0 };
    const overStr = `${Math.floor(currentInn.totalBalls / 6)}.${currentInn.totalBalls % 6}`;
    const crr = (currentInn.totalRuns / (currentInn.totalBalls / 6 || 1)).toFixed(2);

    let rrr = null;
    let runsNeeded = null;
    let ballsRemaining = null;
    if (currentInnIndex === 1 && activeMatch.innings?.[0]) {
        const target = activeMatch.innings[0].totalRuns + 1;
        runsNeeded = target - currentInn.totalRuns;
        const totalOvers = activeMatch.oversPerInnings || tournament?.oversPerInnings || 20;
        ballsRemaining = (totalOvers * 6) - currentInn.totalBalls;
        if (runsNeeded > 0 && ballsRemaining > 0) {
            rrr = (runsNeeded / (ballsRemaining / 6)).toFixed(2);
        }
    }

    return (
        <div className="match-scorecard-container animate-in">
            {/* Match Result Banner at Top */}
            {isCompleted && (
                <div className="result-banner" style={{ marginBottom: '16px', borderRadius: '12px' }}>
                    <div className="result-text" style={{ fontSize: '1.1rem' }}>{activeMatch.result || activeMatch.matchResult || "Match Completed"}</div>
                </div>
            )}

            {/* Score Overview */}
            <div className="viewer-card viewer-card-glow" style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: '700', letterSpacing: '1px', opacity: 0.7 }}>
                        {tournament?.name?.toUpperCase()} | {getTeamName(teamA.id)} vs {getTeamName(teamB.id)}
                    </span>
                    {!isCompleted && <div className="live-indicator">● LIVE</div>}
                </div>

                <div className="score-header">
                    <div className="main-score">
                        {currentInn.totalRuns}<span className="wickets">/{currentInn.totalWickets}</span>
                    </div>
                    <div className="overs-display">
                        <div className="overs-value">{overStr}</div>
                        <div className="overs-label">Overs</div>
                    </div>
                </div>

                <div className="stats-row" style={{ borderBottom: rrr ? '1px solid var(--viewer-glass-border)' : 'none', paddingBottom: rrr ? '10px' : '0' }}>
                    <div className="stat-item">CRR: <span className="stat-value">{crr}</span></div>
                    {currentInnIndex === 1 && activeMatch.innings?.[0] && !isCompleted && (
                        <div className="stat-item">Target: <span className="stat-value">{activeMatch.innings[0].totalRuns + 1}</span></div>
                    )}
                </div>

                {rrr && !isCompleted && (
                    <div className="score-info-row">
                        <div className="rrr-text">RRR: {rrr}</div>
                        <div className="need-text">Need {runsNeeded} runs in {ballsRemaining} balls</div>
                    </div>
                )}
            </div>

            {/* Innings Displays */}
            <div style={{ display: 'grid', gap: '12px' }}>
                {renderInnings(0)}
                {renderInnings(1)}
            </div>
        </div>
    );
};
