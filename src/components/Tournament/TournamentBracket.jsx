import React from 'react';
import { Card, Button, TeamAvatar } from '../Common';

export const TournamentBracket = ({ rounds, teams, onStartMatch, tournament, onGenerateKnockouts, onGenerateFinal, onDeleteFixture }) => {
    console.log("[TournamentBracket] Rendering with rounds:", rounds, "teams:", teams?.length);

    try {
        const getTeamName = (id) => teams?.find(t => t.id === id)?.name || 'TBD';

        const hasRounds = Object.keys(rounds || {}).length > 0;

        if (!hasRounds) {
            return (
                <div style={{ textAlign: 'center', padding: '60px 20px', background: 'rgba(255,255,255,0.02)', borderRadius: '24px', border: '1px dashed var(--glass-border)', margin: '20px' }}>
                    <div style={{ fontSize: '3rem', marginBottom: '20px' }}>📊</div>
                    <h3 style={{ marginBottom: '10px' }}>No Brackets Generated</h3>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '30px', maxWidth: '400px', margin: '0 auto 30px' }}>
                        Once group or league matches are complete, you can generate knockout stages here.
                    </p>

                    {tournament?.currentStage !== 'KNOCKOUT_STAGE' ? (
                        <Button onClick={onGenerateKnockouts} variant="primary">Generate Semi-Finals</Button>
                    ) : (
                        !tournament?.fixtures?.some(f => f.stage === 'FINAL') && (
                            <Button onClick={onGenerateFinal} variant="primary">Generate Grand Final</Button>
                        )
                    )}
                </div>
            );
        }

        return (
            <div className="bracket-wrapper" style={{ padding: '20px 0' }}>
                <div className="bracket-container" style={{
                    display: 'flex',
                    gap: '40px',
                    overflowX: 'auto',
                    alignItems: 'center',
                    minHeight: '400px',
                    paddingBottom: '20px'
                }}>
                    {Object.entries(rounds || {}).map(([stage, data]) => (
                        <div key={stage} className="bracket-round" style={{ flex: '1', minWidth: '240px' }}>
                            <h4 style={{
                                textAlign: 'center',
                                fontSize: '0.8rem',
                                color: 'var(--primary)',
                                textTransform: 'uppercase',
                                letterSpacing: '1px',
                                marginBottom: '20px'
                            }}>
                                {data?.name}
                            </h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: '100%', justifyContent: 'space-around' }}>
                                {data?.matches?.map((mItem) => {
                                    if (!mItem || !mItem.fixture) return null;
                                    const { fixture, match } = mItem;

                                    return (
                                        <div key={fixture?.id} style={{ position: 'relative' }}>
                                            <Card style={{ padding: '12px', border: match?.status === 'COMPLETED' ? '1px solid var(--success)' : '1px solid var(--glass-border)' }}>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: (match?.winnerId && match.winnerId === fixture?.team1Id) ? 'bold' : 'normal', opacity: (match?.winnerId && match.winnerId !== fixture?.team1Id) ? 0.5 : 1 }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                            {(() => {
                                                                const team = teams?.find(t => t.id === fixture?.team1Id);
                                                                return <TeamAvatar name={team?.name} logoUrl={team?.logoUrl} color={team?.color} size="20px" fontSize="0.5rem" />;
                                                            })()}
                                                            <span>{getTeamName(fixture?.team1Id)}</span>
                                                        </div>
                                                        {match?.status === 'COMPLETED' && Array.isArray(match?.innings) && match.innings[0]?.battingTeamId && (
                                                            <span>
                                                                {(() => {
                                                                    const innIdx = fixture?.team1Id === match.innings[0].battingTeamId ? 0 : 1;
                                                                    return match.innings[innIdx]?.totalRuns ?? 0;
                                                                })()}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div style={{ height: '1px', background: 'var(--glass-border)' }}></div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: (match?.winnerId && match.winnerId === fixture?.team2Id) ? 'bold' : 'normal', opacity: (match?.winnerId && match.winnerId !== fixture?.team2Id) ? 0.5 : 1 }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                            {(() => {
                                                                const team = teams?.find(t => t.id === fixture?.team2Id);
                                                                return <TeamAvatar name={team?.name} logoUrl={team?.logoUrl} color={team?.color} size="20px" fontSize="0.5rem" />;
                                                            })()}
                                                            <span>{getTeamName(fixture?.team2Id)}</span>
                                                        </div>
                                                        {match?.status === 'COMPLETED' && Array.isArray(match?.innings) && match.innings[0]?.battingTeamId && (
                                                            <span>
                                                                {(() => {
                                                                    const innIdx = fixture?.team2Id === match.innings[0].battingTeamId ? 0 : 1;
                                                                    return match.innings[innIdx]?.totalRuns ?? 0;
                                                                })()}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                {!match && (
                                                    <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                                                        <Button
                                                            variant="secondary"
                                                            size="small"
                                                            style={{
                                                                padding: '6px',
                                                                minWidth: 'auto',
                                                                background: 'rgba(239, 68, 68, 0.1)',
                                                                color: '#ef4444',
                                                                borderColor: 'rgba(239, 68, 68, 0.2)'
                                                            }}
                                                            onClick={() => onDeleteFixture?.(fixture?.id)}
                                                            title="Remove Fixture"
                                                        >
                                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                                                        </Button>
                                                        <Button
                                                            variant="primary"
                                                            size="small"
                                                            style={{ flex: 1, fontSize: '0.75rem' }}
                                                            onClick={() => onStartMatch?.({
                                                                team1: teams?.find(t => t.id === fixture?.team1Id),
                                                                team2: teams?.find(t => t.id === fixture?.team2Id),
                                                                tournamentId: tournament?.id,
                                                                fixtureId: fixture?.id,
                                                                stage: fixture?.stage
                                                            })}
                                                            disabled={!fixture?.team1Id || !fixture?.team2Id}
                                                        >
                                                            Start Match
                                                        </Button>
                                                    </div>
                                                )}
                                                {match?.status === 'LIVE' && (
                                                    <div style={{ marginTop: '10px', textAlign: 'center', color: 'var(--primary)', fontSize: '0.75rem', fontWeight: 'bold' }}>
                                                        LIVE NOW
                                                    </div>
                                                )}
                                            </Card>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>

                {tournament?.currentStage === 'KNOCKOUT_STAGE' && !tournament?.fixtures?.some(f => f.stage === 'FINAL') && (
                    <div style={{ textAlign: 'center', marginTop: '30px', borderTop: '1px solid var(--glass-border)', paddingTop: '20px' }}>
                        <Button onClick={onGenerateFinal} variant="secondary">Generate Grand Final</Button>
                    </div>
                )}
            </div>
        );
    } catch (err) {
        console.error("[TournamentBracket] Crash caught:", err);
        return <div style={{ padding: '20px', color: 'var(--error)' }}>Rendering Error: {err.message}</div>;
    }
};
