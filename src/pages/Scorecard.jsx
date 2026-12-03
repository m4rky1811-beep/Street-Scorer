import React, { useRef, useEffect } from 'react';
import { Button, EmptyState } from '../components/Common';
import html2pdf from 'html2pdf.js';
import { usePlayerMap } from '../hooks/usePlayers';

export const Scorecard = ({ match, selectedTeamId, onBack, downloadOnMount, onDownloadComplete, onSelectPlayer, isReadOnly = false }) => {
    const scorecardRef = useRef();
    const [activeInnings, setActiveInnings] = React.useState(0);
    const [isGeneratingPDF, setIsGeneratingPDF] = React.useState(false);
    const { resolvePlayer, ensurePlayersLoaded } = usePlayerMap();

    useEffect(() => {
        if (!match) return;
        const rosterRefs = [
            ...(match.teamA?.players || []),
            ...(match.teamB?.players || [])
        ];
        if (ensurePlayersLoaded && rosterRefs.length > 0) {
            ensurePlayersLoaded(rosterRefs).catch(() => { });
        }
    }, [match?.id, match, ensurePlayersLoaded]);

    useEffect(() => {
        if (match) {
            if (match.status === 'LIVE') {
                setActiveInnings(match.currentInningsIndex);
            } else if (selectedTeamId) {
                const index = (match.innings || []).findIndex(inn => inn.battingTeamId === selectedTeamId);
                if (index !== -1) setActiveInnings(index);
                else setActiveInnings(0);
            } else {
                setActiveInnings(0);
            }
        }
    }, [match, selectedTeamId]);

    useEffect(() => {
        if (downloadOnMount && match) {
            // Short delay to ensure rendering is complete
            const timer = setTimeout(() => {
                handleDownloadPDF();
                if (onDownloadComplete) onDownloadComplete();
            }, 800);
            return () => clearTimeout(timer);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [downloadOnMount]);

    if (!match) {
        return (
            <EmptyState
                icon="⚠️"
                title="No match data available"
                description="This match could not be found or has no recorded data."
            >
                {!isReadOnly && (
                    <Button variant="secondary" onClick={onBack} style={{ width: 'auto', padding: '10px 25px' }}>
                        ← Go Back
                    </Button>
                )}
            </EmptyState>
        );
    }

    const innings = match.innings || [];

    const calculateStats = (innings) => {
        const battingStats = {};
        const bowlingStats = {};
        const extras = { wd: 0, nb: 0, b: 0, lb: 0, penalty: 0, total: 0 };
        const fow = [];
        let currentRuns = 0;
        let currentWickets = 0;
        let totalBalls = 0;

        if (!innings || !innings.battingTeamId) return { batting: [], bowling: [], extras, fow, totalRuns: 0, totalWickets: 0, totalBalls: 0 };

        // Initialize from template but RESET ALL STATS
        const battingTeam = innings.battingTeamId === match.teamA?.id ? match.teamA : match.teamB;
        const bowlingTeam = innings.bowlingTeamId === match.teamA?.id ? match.teamA : match.teamB;
        const resolveStatName = (p, team) => (
            p.name && p.name !== 'Unknown'
                ? p.name
                : (resolvePlayer(p.id, team?.playerNames)?.name || p.name || 'Unknown')
        );

        if (innings.battingStats) {
            innings.battingStats.forEach(p => {
                battingStats[p.id] = {
                    id: p.id,
                    name: resolveStatName(p, battingTeam),
                    runs: 0,
                    balls: 0,
                    fours: 0,
                    sixes: 0,
                    dismissed: false,
                    isBatting: false,
                    outDesc: ''
                };
            });
        }

        if (innings.bowlingStats) {
            innings.bowlingStats.forEach(p => {
                bowlingStats[p.id] = {
                    id: p.id,
                    name: resolveStatName(p, bowlingTeam),
                    totalBalls: 0,
                    runs: 0,
                    wickets: 0,
                    maidens: 0
                };
            });
        }

        // Current status is still useful for markings
        if (innings.strikerId && battingStats[innings.strikerId]) battingStats[innings.strikerId].isBatting = true;
        if (innings.nonStrikerId && battingStats[innings.nonStrikerId]) battingStats[innings.nonStrikerId].isBatting = true;

        innings.balls.forEach((ball) => {
            const isIllegal = ball.extraType === 'WD' || ball.extraType === 'NB';

            if (ball.extraType === 'WD') {
                extras.wd += (1 + ball.runs);
                extras.total += (1 + ball.runs);
                currentRuns += (1 + ball.runs);
            } else if (ball.extraType === 'NB') {
                extras.nb += (1 + ball.runs);
                extras.total += (1 + ball.runs);
                currentRuns += (1 + ball.runs);
            } else {
                currentRuns += ball.runs;
                if (!isIllegal) totalBalls += 1;
            }

            // Batsman Stats
            const striker = battingStats[ball.strikerId];
            if (striker) {
                // Batsman gets runs for NB but not WD
                const batsmanRuns = (ball.extraType === 'NB' || ball.extraType === 'NONE' || !ball.extraType) ? ball.runs : 0;
                striker.runs += batsmanRuns;
                if (ball.extraType !== 'WD') striker.balls += 1;
                if (batsmanRuns === 4) striker.fours += 1;
                if (batsmanRuns === 6) striker.sixes += 1;
            }

            if (ball.isWicket) {
                currentWickets += 1;
                const striker = battingStats[ball.strikerId];
                if (striker) {
                    striker.dismissed = true;
                    striker.isBatting = false;
                    striker.outDesc = 'b ' + (bowlingStats[ball.bowlerId]?.name || 'Bowler');
                }
                const over = `${Math.floor(totalBalls / 6)}.${totalBalls % 6}`;
                fow.push({ wickets: currentWickets, runs: currentRuns, player: striker?.name || 'Unknown', over });
            }

            // Bowler Stats
            const bowler = bowlingStats[ball.bowlerId];
            if (bowler) {
                const totalRunsForBall = ((ball.extraType === 'WD' || ball.extraType === 'NB') ? 1 : 0) + ball.runs;
                bowler.runs += totalRunsForBall;
                if (!isIllegal) bowler.totalBalls += 1;
                if (ball.isWicket) bowler.wickets += 1;
            }
        });

        // Audit Log
        const sumBatsmanRuns = Object.values(battingStats).reduce((sum, p) => sum + p.runs, 0);
        console.log(`[Scorecard Audit] Team Total: ${currentRuns}, Batsman Sum: ${sumBatsmanRuns}, Extras: ${extras.total}, Match: ${sumBatsmanRuns + extras.total === currentRuns ? 'PASS' : 'FAIL'}`);

        const formattedBatting = Object.values(battingStats).filter(p => p.balls > 0 || p.isBatting || p.dismissed);
        const formattedBowling = Object.values(bowlingStats).filter(p => p.totalBalls > 0 || p.runs > 0 || p.id === innings.currentBowlerId);

        return { batting: formattedBatting, bowling: formattedBowling, extras, fow, totalRuns: currentRuns, totalWickets: currentWickets, totalBalls };
    };

    return (
        <div className="scorecard-screen" style={{ animation: 'fadeIn 0.5s ease-out', paddingBottom: isReadOnly ? '0' : '2rem' }}>
            {!isReadOnly && (
                <div style={{ display: 'flex', alignItems: 'center', marginBottom: '1.5rem', gap: '1rem' }}>
                    <Button variant="secondary" onClick={onBack} style={{ width: 'auto', padding: '8px 12px' }}>
                        ← Back
                    </Button>
                    <h2 style={{ margin: 0 }}>Match Scorecard</h2>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
                        <Button
                            onClick={() => handleDownloadPDF()}
                            style={{ width: 'auto', padding: '8px 15px', fontSize: '0.85rem', background: 'var(--success)' }}
                        >
                            📥 Download (PDF)
                        </Button>
                    </div>
                </div>
            )}

            <div style={{
                display: 'flex',
                gap: '4px',
                background: 'rgba(255,255,255,0.05)',
                padding: '4px',
                borderRadius: '12px',
                marginBottom: '1.5rem',
                position: 'relative',
                zIndex: 1
            }}>
                {innings.map((inn, idx) => {
                    const team = inn.battingTeamId === match.teamA.id ? match.teamA : match.teamB;
                    const isActive = activeInnings === idx;
                    return (
                        <button
                            key={idx}
                            onClick={() => setActiveInnings(idx)}
                            style={{
                                flex: 1,
                                padding: '10px',
                                border: 'none',
                                borderRadius: '8px',
                                background: isActive ? 'var(--primary)' : 'transparent',
                                color: isActive ? 'white' : 'var(--text-secondary)',
                                fontSize: '0.85rem',
                                fontWeight: isActive ? 'bold' : 'normal',
                                cursor: 'pointer',
                                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                transform: isActive ? 'scale(1.02)' : 'scale(1)',
                                boxShadow: isActive ? '0 4px 15px rgba(0, 150, 255, 0.3)' : 'none'
                            }}
                        >
                            {team.name}
                        </button>
                    );
                })}
            </div>

            <div ref={scorecardRef} className="scorecard-capture-area" style={{ background: 'var(--bg-dark)', borderRadius: '12px' }}>
                <div className="pdf-only-label">Official Match Report</div>
                <div className="pdf-header" style={{ textAlign: 'center', padding: '20px 0' }}>
                    <h1 style={{ margin: '0 0 15px 0', fontSize: '1.5rem', color: 'var(--primary)' }}>
                        {match.result || (['SCHEDULED', 'UPCOMING'].includes(match.status) ? 'Scheduled Match' : 'Match in Progress')}
                    </h1>
                    <div className="match-meta" style={{ display: 'flex', justifyContent: 'center', gap: '20px', opacity: 0.7, fontSize: '0.85rem' }}>
                        <span>📍 {match.venue || 'Local Ground'}</span>
                        <span>📅 {new Date(match.date).toLocaleDateString()}</span>
                    </div>
                </div>

                {innings.length === 0 ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                        <h3 style={{ marginTop: 0 }}>Scorecard not available yet</h3>
                        <p style={{ marginBottom: 0 }}>Scoring will appear here once the match starts.</p>
                    </div>
                ) : innings.map((inn, idx) => {
                    const battingTeam = inn.battingTeamId === match.teamA.id ? match.teamA : match.teamB;
                    const { batting, bowling, extras, fow, totalRuns, totalWickets, totalBalls } = calculateStats(inn);
                    const crr = (totalRuns / (totalBalls / 6 || 1)).toFixed(2);

                    // In UI, only show active innings. In PDF capture, show all
                    const isVisible = activeInnings === idx || isGeneratingPDF;

                    return (
                        <div key={idx}
                            className={`${idx > 0 ? "pdf-page-break" : ""} ${!isVisible ? 'scorecard-inn-hidden' : 'scorecard-inn-visible'}`}
                            style={{
                                marginBottom: '2.5rem',
                                padding: '0 10px',
                                display: isVisible ? 'block' : 'none',
                                animation: isVisible && !isGeneratingPDF ? 'slideUp 0.4s ease-out' : 'none'
                            }}
                        >
                            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '10px 15px', borderRadius: '8px 8px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--glass-border)' }}>
                                <h3 style={{ margin: 0, fontSize: '1rem' }}>{battingTeam.name} <span style={{ fontSize: '0.75rem', opacity: 0.5 }}>({idx === 0 ? '1st' : '2nd'} Innings)</span></h3>
                                <div className="crr-badge">CRR: {crr}</div>
                            </div>

                            {/* Batting Table */}
                            <table className="pro-table pro-batting-table">
                                <thead>
                                    <tr>
                                        <th style={{ width: '50%' }}>Batter</th>
                                        <th style={{ textAlign: 'center' }}>R</th>
                                        <th style={{ textAlign: 'center' }}>B</th>
                                        <th style={{ textAlign: 'center' }}>4s</th>
                                        <th style={{ textAlign: 'center' }}>6s</th>
                                        <th style={{ textAlign: 'right' }}>SR</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {batting.map(p => (
                                        <tr key={p.id}>
                                            <td>
                                                <span
                                                    className="pro-player-name"
                                                    style={{ cursor: onSelectPlayer ? 'pointer' : 'default' }}
                                                    onClick={() => !isReadOnly && onSelectPlayer && onSelectPlayer(p.id)}
                                                >
                                                    {p.name} {p.isBatting ? '*' : ''}
                                                </span>
                                                <span className="pro-dismissal">{p.dismissed ? (p.outDesc || 'Out') : (p.isBatting ? 'Not Out' : '')}</span>
                                            </td>
                                            <td className="pro-stat-bold">{p.runs}</td>
                                            <td className="pro-stat-muted">{p.balls}</td>
                                            <td className="pro-stat-muted" style={{ opacity: 0.5 }}>{p.fours}</td>
                                            <td className="pro-stat-muted" style={{ opacity: 0.5 }}>{p.sixes}</td>
                                            <td className="pro-stat-muted" style={{ color: 'var(--primary)', fontWeight: 'bold' }}>
                                                {p.balls > 0 ? ((p.runs / p.balls) * 100).toFixed(1) : '0.0'}
                                            </td>
                                        </tr>
                                    ))}
                                    {/* Extras Row */}
                                    <tr>
                                        <td>
                                            <span className="pro-player-name" style={{ fontSize: '0.8rem', opacity: 0.7 }}>Extras</span>
                                            <span className="pro-dismissal">(wd {extras.wd}, nb {extras.nb}, lb {extras.lb}, b {extras.b})</span>
                                        </td>
                                        <td className="pro-stat-bold" colSpan="5" style={{ textAlign: 'left', paddingLeft: '12px' }}>{extras.total}</td>
                                    </tr>
                                </tbody>
                            </table>

                            {/* Total Row */}
                            <div className="total-row">
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total ({Math.floor(totalBalls / 6)}.{totalBalls % 6} Overs)</div>
                                <div className="total-score">{totalRuns}/{totalWickets}</div>
                            </div>

                            {/* Bowling Table */}
                            <table className="pro-table pro-bowling-table" style={{ marginTop: '20px' }}>
                                <thead>
                                    <tr>
                                        <th style={{ width: '45%' }}>Bowler</th>
                                        <th style={{ textAlign: 'center' }}>O</th>
                                        <th style={{ textAlign: 'center' }}>M</th>
                                        <th style={{ textAlign: 'center' }}>R</th>
                                        <th style={{ textAlign: 'center' }}>W</th>
                                        <th style={{ textAlign: 'right' }}>Econ</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {bowling.map(p => {
                                        const overs = `${Math.floor(p.totalBalls / 6)}.${p.totalBalls % 6}`;
                                        const econ = p.totalBalls > 0 ? (p.runs / (p.totalBalls / 6)).toFixed(2) : (p.runs > 0 ? '∞' : '0.00');
                                        return (
                                            <tr key={p.id}>
                                                <td>
                                                    <span
                                                        className="pro-player-name"
                                                        style={{ cursor: onSelectPlayer ? 'pointer' : 'default' }}
                                                        onClick={() => !isReadOnly && onSelectPlayer && onSelectPlayer(p.id)}
                                                    >
                                                        {p.name} {p.id === inn.currentBowlerId && '*'}
                                                    </span>
                                                </td>
                                                <td className="pro-stat-muted">{overs}</td>
                                                <td className="pro-stat-muted">{p.maidens}</td>
                                                <td className="pro-stat-muted">{p.runs}</td>
                                                <td className="pro-stat-bold" style={{ color: 'var(--accent)' }}>{p.wickets}</td>
                                                <td className="pro-stat-muted" style={{ color: 'var(--primary)', fontWeight: 'bold' }}>{econ}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>

                            {/* Fall of Wickets */}
                            {fow.length > 0 && (
                                <div style={{ marginTop: '15px', padding: '12px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px' }}>
                                    <div className="crex-label" style={{ marginBottom: '8px' }}>Fall of Wickets</div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.75rem' }}>
                                        {fow.map((w, wIdx) => (
                                            <span key={wIdx} style={{ color: 'var(--text-secondary)' }}>
                                                {w.runs}-{w.wickets} ({w.player}, {w.over}){wIdx < fow.length - 1 ? ' | ' : ''}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}

                <div className="pdf-footer">
                    <div className="branding-logo">Street<span>Scorer</span></div>
                    <div>{new Date().toLocaleString()}</div>
                    <div>Prepared by StreetScorer App</div>
                </div>
            </div>

            <Button onClick={onBack} style={{ marginTop: '1rem', padding: '1.2rem' }}>
                Back to Result
            </Button>
        </div>
    );

    async function handleDownloadPDF() {
        setIsGeneratingPDF(true);
        // Wait for re-render
        await new Promise(resolve => setTimeout(resolve, 100));

        const element = scorecardRef.current;
        const opt = {
            margin: 0,
            filename: `Scorecard_${match.teamA.name}_vs_${match.teamB.name}.pdf`,
            image: { type: 'jpeg', quality: 1 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                letterRendering: true,
                scrollX: 0,
                scrollY: 0,
                windowWidth: 794
            },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        element.classList.add('generating-pdf');

        try {
            await html2pdf().set(opt).from(element).save();
        } finally {
            element.classList.remove('generating-pdf');
            setIsGeneratingPDF(false);
        }
    }
};
