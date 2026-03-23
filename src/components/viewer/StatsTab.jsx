import React, { useMemo } from 'react';
import { calculateTournamentLeaderboards } from '../../utils/tournamentUtils';

export const StatsTab = ({ matches, tournament }) => {
    const leaderboards = useMemo(() => {
        return calculateTournamentLeaderboards(matches, tournament.teams, { includeLive: true });
    }, [matches, tournament.teams]);

    const renderStatCard = (title, icon, data, statKey, unit = '') => (
        <div className="viewer-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', borderBottom: '1px solid var(--viewer-glass-border)', paddingBottom: '12px' }}>
                <span style={{ fontSize: '1.2rem' }}>{icon}</span>
                <span style={{ fontWeight: '700', letterSpacing: '1px', textTransform: 'uppercase', fontSize: '0.9rem' }}>{title}</span>
            </div>
            <div style={{ display: 'grid', gap: '12px' }}>
                {data.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '10px', opacity: 0.5, fontSize: '0.8rem' }}>No data available</div>
                ) : (
                    data.slice(0, 5).map((player, idx) => (
                        <div key={player.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <span style={{ color: 'var(--viewer-neon-teal)', fontWeight: '800', fontSize: '0.8rem', minWidth: '20px' }}>#{idx + 1}</span>
                                <div>
                                    <div style={{ fontWeight: '700', fontSize: '0.9rem' }}>{player.name}</div>
                                    <div style={{ fontSize: '0.7rem', color: 'var(--viewer-text-muted)' }}>{player.teamName}</div>
                                </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <span style={{ color: 'var(--viewer-neon-teal)', fontWeight: '800', fontSize: '1rem' }}>{statKey === 'mvpScore' ? player[statKey].toFixed(1) : player[statKey]}</span>
                                <span style={{ fontSize: '0.7rem', color: 'var(--viewer-text-muted)', marginLeft: '4px' }}>{unit}</span>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );

    return (
        <div className="animate-in" style={{ display: 'grid', gap: '16px' }}>
            {renderStatCard('Top Scorers', '🏏', leaderboards.topScorers, 'runs', 'Runs')}
            {renderStatCard('Top Wicket Takers', '🎯', leaderboards.topWicketTakers, 'wickets', 'Wkts')}
            {renderStatCard('Tournament MVP', '🌟', leaderboards.mvp, 'mvpScore', 'Pts')}
        </div>
    );
};
