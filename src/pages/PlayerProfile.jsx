import React, { useState, useEffect } from 'react';
import { playersDB } from '../utils/db';
import { Card, Button, EmptyState } from '../components/Common';

export const PlayerProfile = ({ playerId, onBack }) => {
    const [player, setPlayer] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const loadPlayer = async () => {
            try {
                const data = await playersDB.getById(playerId);
                setPlayer(data);
            } catch (err) {
                console.error("Failed to load player profile:", err);
            } finally {
                setLoading(false);
            }
        };
        loadPlayer();
    }, [playerId]);

    if (loading) return <div className="loading" style={{ padding: '2rem', textAlign: 'center' }}>Loading profile...</div>;

    if (!player) {
        return (
            <EmptyState
                icon="👤"
                title="Player not found"
                description="We couldn't find the profile for this player."
            >
                <Button onClick={onBack}>Go Back</Button>
            </EmptyState>
        );
    }

    const { batting, bowling } = player.stats;
    const battingAvg = batting.innings - batting.notOuts > 0
        ? (batting.runs / (batting.innings - batting.notOuts)).toFixed(2)
        : (batting.runs > 0 ? batting.runs.toFixed(2) : '-');
    const battingSR = batting.balls > 0 ? ((batting.runs / batting.balls) * 100).toFixed(2) : '-';

    const bowlingEcon = bowling.ballsBowled > 0 ? ((bowling.runsConceded / bowling.ballsBowled) * 6).toFixed(2) : '-';
    const bowlingAvg = bowling.wickets > 0 ? (bowling.runsConceded / bowling.wickets).toFixed(2) : '-';

    return (
        <div className="player-profile" style={{ padding: '1rem' }}>
            <header style={{ display: 'flex', alignItems: 'center', marginBottom: '2rem', gap: '1rem' }}>
                <button onClick={onBack} className="back-btn" style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '1.2rem', cursor: 'pointer' }}>←</button>
                <h2 style={{ margin: 0 }}>{player.name}</h2>
            </header>

            {/* Badges Section */}
            {player.badges && player.badges.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '1.5rem' }}>
                    {player.badges.map(badge => (
                        <div key={badge} style={{
                            background: 'rgba(74, 222, 128, 0.1)',
                            color: 'var(--stadium-highlight)',
                            padding: '4px 12px',
                            borderRadius: '20px',
                            fontSize: '0.7rem',
                            fontWeight: 'bold',
                            border: '1px solid var(--stadium-highlight)'
                        }}>
                            ✨ {badge.toUpperCase()}
                        </div>
                    ))}
                </div>
            )}

            <div style={{ display: 'grid', gap: '1.5rem' }}>
                {/* Batting Stats */}
                <Card>
                    <h3 style={{ margin: '0 0 1rem 0', color: 'var(--primary)', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>🏏</span> Batting Career
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', textAlign: 'center' }}>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{batting.innings}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Innings</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{batting.runs}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Runs</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{batting.notOuts}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>N.O.</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--stadium-highlight)' }}>{battingAvg}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Average</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{battingSR}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>St. Rate</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{batting.sixes}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>6s</div>
                        </div>
                    </div>
                </Card>

                {/* Bowling Stats */}
                <Card>
                    <h3 style={{ margin: '0 0 1rem 0', color: 'var(--primary)', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>🥎</span> Bowling Career
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', textAlign: 'center' }}>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{bowling.wickets}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Wickets</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{bowlingEcon}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Econ.</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{bowlingAvg}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Average</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{Math.floor(bowling.ballsBowled / 6)}.{bowling.ballsBowled % 6}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Overs</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{bowling.runsConceded}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Runs</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{bowling.maidens}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Maidens</div>
                        </div>
                    </div>
                </Card>

                <div style={{ fontSize: '0.7rem', opacity: 0.5, textAlign: 'center', marginTop: '1rem' }}>
                    ID: {player.id} • Created: {new Date(player.createdAt).toLocaleDateString()}
                    {player.ownerUid ? ` • Linked: ${player.ownerUid.substring(0, 8)}...` : ' • Guest Profile'}
                </div>
            </div>
        </div>
    );
};
