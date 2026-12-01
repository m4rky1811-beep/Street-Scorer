import React from 'react';

export const InfoTab = ({ tournament }) => {
    return (
        <div className="animate-in">
            <div className="viewer-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', borderBottom: '1px solid var(--viewer-glass-border)', paddingBottom: '12px' }}>
                    <span style={{ fontSize: '1.2rem' }}>🏆</span>
                    <span style={{ fontWeight: '700', letterSpacing: '1px', textTransform: 'uppercase', fontSize: '0.9rem' }}>Tournament Details</span>
                </div>
                <div style={{ display: 'grid', gap: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--viewer-text-muted)' }}>Name</span>
                        <span style={{ fontWeight: '700' }}>{tournament.name}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--viewer-text-muted)' }}>Format</span>
                        <span style={{ fontWeight: '700' }}>{tournament.format?.replace('_', ' ')}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--viewer-text-muted)' }}>Teams</span>
                        <span style={{ fontWeight: '700' }}>{tournament.teams?.length || 0}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--viewer-text-muted)' }}>Overs per Innings</span>
                        <span style={{ fontWeight: '700' }}>{tournament.oversPerInnings || 20}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--viewer-text-muted)' }}>Status</span>
                        <span style={{ fontWeight: '700', color: 'var(--viewer-neon-teal)' }}>{tournament.status || 'ACTIVE'}</span>
                    </div>
                </div>
            </div>

            <div className="viewer-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', borderBottom: '1px solid var(--viewer-glass-border)', paddingBottom: '12px' }}>
                    <span style={{ fontSize: '1.2rem' }}>👥</span>
                    <span style={{ fontWeight: '700', letterSpacing: '1px', textTransform: 'uppercase', fontSize: '0.9rem' }}>Participating Teams</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    {tournament.teams?.map(team => (
                        <div key={team.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(255,255,255,0.03)', padding: '10px', borderRadius: '12px', border: '1px solid var(--viewer-glass-border)' }}>
                            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: team.color || 'var(--viewer-neon-teal)' }}></div>
                            <span style={{ fontWeight: '600', fontSize: '0.85rem' }}>{team.name}</span>
                        </div>
                    ))}
                </div>
            </div>

            <div style={{ textAlign: 'center', marginTop: '40px', opacity: 0.5, fontSize: '0.8rem' }}>
                Viewer Mode v2.0.0 • Powered by CricScorer
            </div>
        </div>
    );
};
