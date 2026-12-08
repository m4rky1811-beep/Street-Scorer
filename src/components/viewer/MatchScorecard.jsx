import React, { useState, useMemo } from 'react';

const formatOvers = (totalBalls = 0) => {
    const balls = Number(totalBalls) || 0;
    return `${Math.floor(balls / 6)}.${balls % 6}`;
};

const parseCricketOversToDecimal = (oversVal, totalBalls) => {
    if (Number(totalBalls) > 0) return Number(totalBalls) / 6;
    const raw = Number(oversVal) || 0;
    if (raw <= 0) return 0;
    const whole = Math.floor(raw);
    const partialBalls = Math.round((raw - whole) * 10);
    return whole + partialBalls / 6;
};

const buildPlayerLookup = (inn, teamA, teamB) => {
    const map = new Map();
    const register = (id, name) => {
        if (id && name && !/^unknown/i.test(String(name).trim())) {
            map.set(id, String(name).trim());
        }
    };
    [teamA, teamB].forEach(team => {
        if (!team) return;
        if (team.playerNames && typeof team.playerNames === 'object') {
            Object.entries(team.playerNames).forEach(([id, name]) => register(id, name));
        }
        (team.players || []).forEach(p => {
            if (p && typeof p === 'object') {
                register(p.id || p.resolvedPlayer?.id, p.name || p.fullName || p.resolvedPlayer?.name);
            }
        });
    });
    (inn?.battingStats || []).forEach(p => register(p.id, p.name));
    (inn?.bowlingStats || []).forEach(p => register(p.id, p.name));
    return map;
};

const formatDismissalDescription = (player, inn, playerNames) => {
    if (player.outType) return player.outType;
    if (player.outDesc) return player.outDesc;
    if (player.dismissalText) return player.dismissalText;

    const wicketBall = (inn?.balls || []).find(
        b => b?.isWicket && (b.outBatsmanId === player.id || (!b.outBatsmanId && b.strikerId === player.id))
    );

    if (!wicketBall) return 'Out';

    const bowlerName = (wicketBall.bowlerId && playerNames.get(wicketBall.bowlerId)) || 'Bowler';
    const fielderName = (wicketBall.fielderId && playerNames.get(wicketBall.fielderId)) || '';
    const assistName = (wicketBall.assistId && playerNames.get(wicketBall.assistId)) || '';
    const wType = String(wicketBall.wicketType || '').toUpperCase().replace(/\s+/g, '_');

    switch (wType) {
        case 'BOWLED':
            return `b ${bowlerName}`;
        case 'CAUGHT':
            if (wicketBall.fielderId && wicketBall.fielderId === wicketBall.bowlerId) {
                return `c & b ${bowlerName}`;
            }
            return fielderName ? `c ${fielderName} b ${bowlerName}` : `c & b ${bowlerName}`;
        case 'LBW':
            return `lbw b ${bowlerName}`;
        case 'STUMPED':
            return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
        case 'RUN_OUT': {
            const fielders = [fielderName, assistName && assistName !== fielderName ? assistName : ''].filter(Boolean);
            return fielders.length ? `run out (${fielders.join(' / ')})` : 'run out';
        }
        case 'HIT_WICKET':
            return `hit wicket b ${bowlerName}`;
        case 'RETIRED_HURT':
        case 'RETIRED_OUT':
            return wType.toLowerCase().replace('_', ' ');
        default:
            return bowlerName ? `b ${bowlerName}` : 'Out';
    }
};

const getBatterStatus = (player, inn, isLiveInnings, playerNames) => {
    const wicketBall = (inn?.balls || []).find(
        b => b?.isWicket && (b.outBatsmanId === player.id || (!b.outBatsmanId && b.strikerId === player.id))
    );
    const isDismissed = Boolean(player.dismissed || player.outType || player.outDesc || player.dismissalText || wicketBall);
    const isAtCrease = player.id === inn?.strikerId || player.id === inn?.nonStrikerId;
    const hasBatted = Number(player.balls) > 0 || Number(player.runs) > 0;

    if (isDismissed) {
        return {
            state: 'dismissed',
            label: formatDismissalDescription(player, inn, playerNames)
        };
    }
    if (isLiveInnings && isAtCrease) {
        return { state: 'batting', label: 'batting' };
    }
    if (hasBatted || isAtCrease) {
        return { state: 'not_out', label: 'not out' };
    }
    return { state: 'yet_to_bat', label: 'yet to bat' };
};

const CollapsibleSection = ({ title, subtitle, children, defaultOpen = false, isLive = false }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className={`lv2-accordion ${isOpen ? 'open' : ''} ${isLive ? 'is-live' : ''}`}>
            <button
                type="button"
                className="lv2-accordion-trigger"
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
            >
                <div className="lv2-accordion-title-wrap">
                    <span className="lv2-accordion-title">{title}</span>
                    {subtitle && <span className="lv2-accordion-score">{subtitle}</span>}
                    {isLive && <span className="lv2-pill-live">LIVE</span>}
                </div>
                <span className="lv2-accordion-chevron" aria-hidden="true">▾</span>
            </button>
            {isOpen && <div className="lv2-accordion-body">{children}</div>}
        </div>
    );
};

export const MatchScorecard = ({ activeMatch, getTeamName, tournament }) => {
    const [matchTab, setMatchTab] = useState('overview'); // overview | scorecard | commentary

    const teamA = useMemo(() => (Array.isArray(activeMatch?.teamA) ? activeMatch.teamA[0] : activeMatch?.teamA) || {}, [activeMatch]);
    const teamB = useMemo(() => (Array.isArray(activeMatch?.teamB) ? activeMatch.teamB[0] : activeMatch?.teamB) || {}, [activeMatch]);

    if (!activeMatch) return null;

    const resolveTeamName = (teamObj, fallback) => {
        if (teamObj?.name) return teamObj.name;
        if (teamObj?.id && typeof getTeamName === 'function') {
            const resolved = getTeamName(teamObj.id);
            if (resolved && resolved !== 'Unknown Team') return resolved;
        }
        return fallback;
    };

    const isCompleted = activeMatch.status === 'COMPLETED';
    const currentInnIndex = activeMatch.currentInningsIndex ?? (isCompleted ? Math.max(0, (activeMatch.innings?.length || 1) - 1) : 0);
    const currentInn = activeMatch.innings?.[currentInnIndex] || { totalRuns: 0, totalWickets: 0, totalBalls: 0, balls: [] };
    const totalOvers = activeMatch.oversPerInnings || tournament?.matchOvers || tournament?.oversPerInnings || 20;

    const currentInnTeam = currentInn.battingTeamId === teamB.id ? teamB : teamA;
    const otherTeam = currentInnTeam.id === teamA.id ? teamB : teamA;
    const currentTeamName = resolveTeamName(currentInnTeam, 'Team A');
    const otherTeamName = resolveTeamName(otherTeam, 'Team B');

    const overStr = formatOvers(currentInn.totalBalls);
    const oversDecimal = (Number(currentInn.totalBalls) || 0) / 6;
    const crr = oversDecimal > 0 ? ((Number(currentInn.totalRuns) || 0) / oversDecimal).toFixed(2) : '0.00';

    let target = null;
    let rrr = null;
    let runsNeeded = null;
    let ballsRemaining = null;
    if (currentInnIndex === 1 && activeMatch.innings?.[0]) {
        target = (Number(activeMatch.innings[0].totalRuns) || 0) + 1;
        runsNeeded = target - (Number(currentInn.totalRuns) || 0);
        ballsRemaining = Math.max(0, (totalOvers * 6) - (Number(currentInn.totalBalls) || 0));
        if (runsNeeded > 0 && ballsRemaining > 0) {
            rrr = (runsNeeded / (ballsRemaining / 6)).toFixed(2);
        }
    }

    const currentPlayerNames = buildPlayerLookup(currentInn, teamA, teamB);
    const isCurrentInnLive = !isCompleted;

    const striker = (currentInn.battingStats || []).find(p => p.id === currentInn.strikerId);
    const nonStriker = (currentInn.battingStats || []).find(p => p.id === currentInn.nonStrikerId);
    const activeBatters = [striker, nonStriker].filter(Boolean);
    const currentBowler = (currentInn.bowlingStats || []).find(p => p.id === currentInn.currentBowlerId);

    const renderBallPill = (ball, idx) => {
        let cls = 'lv2-ball';
        let label = String(ball.runs ?? 0);
        if (ball.isWicket) {
            cls += ' is-wicket';
            label = 'W';
        } else if (ball.extraType && ball.extraType !== 'NONE') {
            cls += ' is-extra';
            const extraShort = ball.extraType === 'WD' ? 'wd' : ball.extraType === 'NB' ? 'nb' : ball.extraType.toLowerCase();
            label = Number(ball.runs) > 0 ? `${ball.runs}${extraShort}` : extraShort;
        } else if (Number(ball.runs) === 6) {
            cls += ' is-six';
        } else if (Number(ball.runs) === 4) {
            cls += ' is-four';
        } else if (Number(ball.runs) === 0) {
            cls += ' is-dot';
            label = '•';
        }
        return <span key={idx} className={cls}>{label}</span>;
    };

    const renderInningsScorecard = (innIndex) => {
        const inn = activeMatch.innings?.[innIndex];
        const isLiveInnings = !isCompleted && currentInnIndex === innIndex;
        const innTeam = inn?.battingTeamId === teamB.id ? teamB : inn?.battingTeamId === teamA.id ? teamA : (innIndex === 0 ? teamA : teamB);
        const innTeamName = resolveTeamName(innTeam, innIndex === 0 ? 'Team A' : 'Team B');

        if (!inn) {
            if (innIndex === 1 && !isCompleted) {
                return (
                    <div key={innIndex} className="lv2-card lv2-empty-innings">
                        <span>Second innings yet to begin</span>
                    </div>
                );
            }
            return null;
        }

        const innOvers = formatOvers(inn.totalBalls);
        const playerNames = buildPlayerLookup(inn, teamA, teamB);
        const extrasObj = inn.extras || {};
        const extrasTotal = Number(extrasObj.total) || ((Number(extrasObj.wd) || 0) + (Number(extrasObj.nb) || 0) + (Number(extrasObj.lb) || 0) + (Number(extrasObj.b) || 0));

        return (
            <CollapsibleSection
                key={innIndex}
                title={`${innTeamName} Innings`}
                subtitle={`${inn.totalRuns ?? 0}/${inn.totalWickets ?? 0} (${innOvers})`}
                defaultOpen={isLiveInnings || (isCompleted && innIndex === currentInnIndex)}
                isLive={isLiveInnings}
            >
                <div className="lv2-table-wrap">
                    <table className="lv2-table">
                        <thead>
                            <tr>
                                <th>Batter</th>
                                <th className="num">R</th>
                                <th className="num">B</th>
                                <th className="num">4s</th>
                                <th className="num">6s</th>
                                <th className="num">SR</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(inn.battingStats || []).map(p => {
                                const status = getBatterStatus(p, inn, isLiveInnings, playerNames);
                                const balls = Number(p.balls) || 0;
                                const runs = Number(p.runs) || 0;
                                const sr = balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0';
                                const isStriker = isLiveInnings && p.id === inn.strikerId;
                                const isActive = status.state === 'batting';
                                return (
                                    <tr key={p.id} className={isActive ? 'lv2-row-active' : ''}>
                                        <td>
                                            <div className="lv2-player-name">
                                                {p.name || playerNames.get(p.id) || 'Player'}
                                                {isActive && <span className="lv2-crease-star">{isStriker ? '*' : ''}</span>}
                                            </div>
                                            <div className={`lv2-dismissal status-${status.state}`}>{status.label}</div>
                                        </td>
                                        <td className="num lv2-runs-cell">{runs}</td>
                                        <td className="num muted">{balls}</td>
                                        <td className="num">{Number(p.fours) || 0}</td>
                                        <td className="num">{Number(p.sixes) || 0}</td>
                                        <td className="num muted">{sr}</td>
                                    </tr>
                                );
                            })}
                            <tr className="lv2-extras-row">
                                <td>
                                    <span className="lv2-extras-label">Extras</span>
                                    {(extrasObj.wd || extrasObj.nb || extrasObj.lb || extrasObj.b) ? (
                                        <span className="lv2-extras-breakdown">
                                            (wd {extrasObj.wd || 0}, nb {extrasObj.nb || 0}, lb {extrasObj.lb || 0}, b {extrasObj.b || 0})
                                        </span>
                                    ) : null}
                                </td>
                                <td className="num lv2-runs-cell" colSpan="5">{extrasTotal}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <div className="lv2-section-divider" />

                <div className="lv2-table-wrap">
                    <table className="lv2-table">
                        <thead>
                            <tr>
                                <th>Bowler</th>
                                <th className="num">O</th>
                                <th className="num">M</th>
                                <th className="num">R</th>
                                <th className="num">W</th>
                                <th className="num">ECO</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(inn.bowlingStats || [])
                                .filter(p => Number(p.overs) > 0 || Number(p.totalBalls) > 0 || Number(p.runs) > 0 || Number(p.wickets) > 0 || (isLiveInnings && p.id === inn.currentBowlerId))
                                .map(p => {
                                    const oversDecimalVal = parseCricketOversToDecimal(p.overs, p.totalBalls);
                                    const eco = oversDecimalVal > 0 ? ((Number(p.runs) || 0) / oversDecimalVal).toFixed(2) : '0.00';
                                    const isCurrentBowler = isLiveInnings && p.id === inn.currentBowlerId;
                                    const oversDisplay = Number(p.totalBalls) > 0 ? formatOvers(p.totalBalls) : (p.overs ?? 0);
                                    return (
                                        <tr key={p.id} className={isCurrentBowler ? 'lv2-row-active' : ''}>
                                            <td>
                                                <div className="lv2-player-name">
                                                    {p.name || playerNames.get(p.id) || 'Bowler'}
                                                    {isCurrentBowler && <span className="lv2-bowler-dot" aria-label="Current bowler">●</span>}
                                                </div>
                                            </td>
                                            <td className="num">{oversDisplay}</td>
                                            <td className="num muted">{Number(p.maidens) || 0}</td>
                                            <td className="num">{Number(p.runs) || 0}</td>
                                            <td className="num lv2-wickets-cell">{Number(p.wickets) || 0}</td>
                                            <td className="num muted">{eco}</td>
                                        </tr>
                                    );
                                })}
                        </tbody>
                    </table>
                </div>

                {inn.fallOfWickets?.length > 0 && (
                    <div className="lv2-fow-section">
                        <div className="lv2-subheading">Fall of Wickets</div>
                        <div className="lv2-fow-list">
                            {inn.fallOfWickets.map((fow, idx) => (
                                <span key={idx} className="lv2-fow-chip">
                                    <strong>{fow.score}/{fow.wicketNumber}</strong> ({fow.over}) {fow.batsmanName}
                                </span>
                            ))}
                        </div>
                    </div>
                )}
            </CollapsibleSection>
        );
    };

    const buildCommentaryFeed = () => {
        const balls = currentInn.balls || [];
        if (balls.length === 0) return [];
        let legalBallCount = 0;
        const entries = balls.map((ball, idx) => {
            const isExtraLegal = ball.extraType !== 'WD' && ball.extraType !== 'NB';
            if (isExtraLegal) legalBallCount += 1;
            const overLabel = `${Math.floor(Math.max(0, legalBallCount - (isExtraLegal ? 1 : 0)) / 6)}.${(Math.max(0, legalBallCount - (isExtraLegal ? 1 : 0)) % 6) + (isExtraLegal ? 1 : 0)}`;
            const bowler = (ball.bowlerId && currentPlayerNames.get(ball.bowlerId)) || 'Bowler';
            const batter = (ball.strikerId && currentPlayerNames.get(ball.strikerId)) || 'Batter';
            let summary = `${bowler} to ${batter}, `;
            if (ball.isWicket) {
                const wType = ball.wicketType ? String(ball.wicketType).replace(/_/g, ' ').toLowerCase() : 'out';
                summary += `WICKET (${wType})!`;
            } else if (ball.extraType === 'WD') {
                summary += `wide${Number(ball.runs) > 0 ? ` + ${ball.runs} run${Number(ball.runs) > 1 ? 's' : ''}` : ''}.`;
            } else if (ball.extraType === 'NB') {
                summary += `no ball${Number(ball.runs) > 0 ? ` + ${ball.runs} run${Number(ball.runs) > 1 ? 's' : ''}` : ''}.`;
            } else if (Number(ball.runs) === 6) {
                summary += 'SIX! Maximum!';
            } else if (Number(ball.runs) === 4) {
                summary += 'FOUR! Boundary!';
            } else if (Number(ball.runs) === 0) {
                summary += 'no run.';
            } else {
                summary += `${ball.runs} run${Number(ball.runs) > 1 ? 's' : ''}.`;
            }
            return { idx, overLabel, ball, summary };
        });
        return entries.reverse();
    };

    const commentaryEntries = buildCommentaryFeed();

    return (
        <div className="lv2-match-wrap">
            {isCompleted && (
                <div className="lv2-result-banner">
                    {activeMatch.result || activeMatch.matchResult || 'Match Completed'}
                </div>
            )}

            {/* Broadcast Hero Scoreboard */}
            <section className="lv2-scoreboard-card">
                <div className="lv2-scoreboard-top">
                    <div className="lv2-match-context">
                        <span className="lv2-context-primary">
                            {tournament?.name || `${resolveTeamName(teamA, 'Team A')} vs ${resolveTeamName(teamB, 'Team B')}`}
                        </span>
                        {(activeMatch.venue || activeMatch.stage) && (
                            <span className="lv2-context-secondary">
                                {[activeMatch.stage && activeMatch.stage.replace(/_/g, ' '), activeMatch.venue].filter(Boolean).join(' • ')}
                            </span>
                        )}
                    </div>
                    <span className={`lv2-status-badge ${isCompleted ? 'is-completed' : 'is-live'}`}>
                        {!isCompleted && <span className="lv2-live-dot" aria-hidden="true" />}
                        {isCompleted ? 'COMPLETED' : 'LIVE'}
                    </span>
                </div>

                <div className="lv2-innings-summary-strip">
                    <div className="lv2-team-pill is-batting">
                        <span className="lv2-team-tag">{currentTeamName}</span>
                        <span className="lv2-innings-tag">{currentInnIndex === 0 ? '1st Inn' : '2nd Inn'}</span>
                    </div>
                    {activeMatch.innings?.[0] && currentInnIndex === 1 && (
                        <div className="lv2-opponent-score">
                            {otherTeamName}: <strong>{activeMatch.innings[0].totalRuns ?? 0}/{activeMatch.innings[0].totalWickets ?? 0}</strong> ({formatOvers(activeMatch.innings[0].totalBalls)})
                        </div>
                    )}
                </div>

                <div className="lv2-hero-score-row">
                    <div className="lv2-hero-runs">
                        {currentInn.totalRuns ?? 0}
                        <span className="lv2-hero-wickets">/{currentInn.totalWickets ?? 0}</span>
                    </div>
                    <div className="lv2-hero-overs">
                        <div className="lv2-overs-num">{overStr}</div>
                        <div className="lv2-overs-cap">Overs / {totalOvers}</div>
                    </div>
                </div>

                <div className="lv2-rates-bar">
                    <div className="lv2-rate-chip">
                        <span>CRR</span>
                        <strong>{crr}</strong>
                    </div>
                    {target !== null && !isCompleted && (
                        <div className="lv2-rate-chip">
                            <span>Target</span>
                            <strong>{target}</strong>
                        </div>
                    )}
                    {rrr !== null && !isCompleted && (
                        <div className="lv2-rate-chip is-accent">
                            <span>RRR</span>
                            <strong>{rrr}</strong>
                        </div>
                    )}
                </div>

                {runsNeeded !== null && ballsRemaining !== null && runsNeeded > 0 && !isCompleted && (
                    <div className="lv2-chase-banner">
                        {currentTeamName} need <strong>{runsNeeded}</strong> {runsNeeded === 1 ? 'run' : 'runs'} from <strong>{ballsRemaining}</strong> {ballsRemaining === 1 ? 'ball' : 'balls'}
                    </div>
                )}
            </section>

            {/* Sub-Navigation: Overview | Scorecard | Commentary */}
            <div className="lv2-subtabs" role="tablist" aria-label="Match views">
                {[
                    ['overview', 'Overview'],
                    ['scorecard', 'Scorecard'],
                    ['commentary', 'Commentary']
                ].map(([key, label]) => (
                    <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={matchTab === key}
                        className={`lv2-subtab ${matchTab === key ? 'active' : ''}`}
                        onClick={() => setMatchTab(key)}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {matchTab === 'overview' && (
                <div className="lv2-overview-stack">
                    {/* Recent Balls */}
                    <section className="lv2-card">
                        <div className="lv2-card-header-row">
                            <span className="lv2-subheading">Recent Balls</span>
                            <span className="lv2-muted-note">Last {Math.min(12, (currentInn.balls || []).length)} deliveries</span>
                        </div>
                        <div className="lv2-balls-strip">
                            {(currentInn.balls || []).length === 0 ? (
                                <span className="lv2-muted-note">No deliveries bowled yet</span>
                            ) : (
                                currentInn.balls.slice(-12).map((ball, idx) => renderBallPill(ball, idx))
                            )}
                        </div>
                    </section>

                    {/* Active Batting & Partnership */}
                    {isCurrentInnLive && (
                        <section className="lv2-card">
                            <div className="lv2-card-header-row">
                                <span className="lv2-subheading">Batters at Crease</span>
                                <span className="lv2-partnership-badge">
                                    Partnership: <strong>{currentInn.currentPartnership?.runs ?? 0}</strong> ({currentInn.currentPartnership?.balls ?? 0})
                                </span>
                            </div>
                            {activeBatters.length === 0 ? (
                                <p className="lv2-muted-note">Waiting for batters to take guard</p>
                            ) : (
                                <div className="lv2-table-wrap">
                                    <table className="lv2-table">
                                        <thead>
                                            <tr>
                                                <th>Batter</th>
                                                <th className="num">R</th>
                                                <th className="num">B</th>
                                                <th className="num">4s</th>
                                                <th className="num">6s</th>
                                                <th className="num">SR</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {activeBatters.map(b => {
                                                const isStriker = b.id === currentInn.strikerId;
                                                const balls = Number(b.balls) || 0;
                                                const runs = Number(b.runs) || 0;
                                                const sr = balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0';
                                                return (
                                                    <tr key={b.id} className={isStriker ? 'lv2-row-active' : ''}>
                                                        <td>
                                                            <div className="lv2-player-name">
                                                                {b.name || currentPlayerNames.get(b.id) || 'Batter'}
                                                                {isStriker && <span className="lv2-crease-star">*</span>}
                                                            </div>
                                                        </td>
                                                        <td className="num lv2-runs-cell">{runs}</td>
                                                        <td className="num muted">{balls}</td>
                                                        <td className="num">{Number(b.fours) || 0}</td>
                                                        <td className="num">{Number(b.sixes) || 0}</td>
                                                        <td className="num muted">{sr}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            <div className="lv2-partnership-bar">
                                <div
                                    className="lv2-partnership-fill"
                                    style={{ width: `${Math.min(100, ((currentInn.currentPartnership?.runs ?? 0) / 100) * 100)}%` }}
                                />
                            </div>
                        </section>
                    )}

                    {/* Current Bowler */}
                    {isCurrentInnLive && currentBowler && (
                        <section className="lv2-card">
                            <div className="lv2-card-header-row">
                                <span className="lv2-subheading">Current Bowler</span>
                            </div>
                            <div className="lv2-table-wrap">
                                <table className="lv2-table">
                                    <thead>
                                        <tr>
                                            <th>Bowler</th>
                                            <th className="num">O</th>
                                            <th className="num">M</th>
                                            <th className="num">R</th>
                                            <th className="num">W</th>
                                            <th className="num">ECO</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr className="lv2-row-active">
                                            <td>
                                                <div className="lv2-player-name">
                                                    {currentBowler.name || currentPlayerNames.get(currentBowler.id) || 'Bowler'}
                                                    <span className="lv2-bowler-dot" aria-label="Bowling">●</span>
                                                </div>
                                            </td>
                                            <td className="num">{Number(currentBowler.totalBalls) > 0 ? formatOvers(currentBowler.totalBalls) : (currentBowler.overs ?? 0)}</td>
                                            <td className="num muted">{Number(currentBowler.maidens) || 0}</td>
                                            <td className="num">{Number(currentBowler.runs) || 0}</td>
                                            <td className="num lv2-wickets-cell">{Number(currentBowler.wickets) || 0}</td>
                                            <td className="num muted">
                                                {(() => {
                                                    const dec = parseCricketOversToDecimal(currentBowler.overs, currentBowler.totalBalls);
                                                    return dec > 0 ? ((Number(currentBowler.runs) || 0) / dec).toFixed(2) : '0.00';
                                                })()}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}

                    {currentInn.fallOfWickets?.length > 0 && (
                        <section className="lv2-card">
                            <div className="lv2-subheading">Fall of Wickets</div>
                            <div className="lv2-fow-list">
                                {currentInn.fallOfWickets.map((fow, idx) => (
                                    <span key={idx} className="lv2-fow-chip">
                                        <strong>{fow.score}/{fow.wicketNumber}</strong> ({fow.over}) {fow.batsmanName}
                                    </span>
                                ))}
                            </div>
                        </section>
                    )}
                </div>
            )}

            {matchTab === 'scorecard' && (
                <div className="lv2-innings-stack">
                    {renderInningsScorecard(0)}
                    {renderInningsScorecard(1)}
                </div>
            )}

            {matchTab === 'commentary' && (
                <section className="lv2-card">
                    <div className="lv2-card-header-row">
                        <span className="lv2-subheading">Ball-by-Ball Commentary</span>
                        <span className="lv2-muted-note">{commentaryEntries.length} deliveries</span>
                    </div>
                    {commentaryEntries.length === 0 ? (
                        <p className="lv2-muted-note" style={{ padding: '12px 0' }}>Commentary will appear once play begins.</p>
                    ) : (
                        <div className="lv2-commentary-list">
                            {commentaryEntries.map(item => (
                                <div key={item.idx} className="lv2-commentary-item">
                                    <span className="lv2-comm-over">{item.overLabel}</span>
                                    {renderBallPill(item.ball, item.idx)}
                                    <span className="lv2-comm-text">{item.summary}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
};
