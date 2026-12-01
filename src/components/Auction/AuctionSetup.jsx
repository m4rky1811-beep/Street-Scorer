import React, { useState } from 'react';
import { Button, Card, Input } from '../Common';

export const AuctionSetup = ({ onComplete }) => {
    const [teamInput, setTeamInput] = useState('');
    const [budget, setBudget] = useState(5000);
    const [basePrice, setBasePrice] = useState(0);
    const [playerInput, setPlayerInput] = useState('');
    const [error, setError] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        setError('');

        const teams = teamInput.split(/,|\n/).map(t => t.trim()).filter(t => t);
        const players = playerInput.split(/,|\n/).map(p => p.trim()).filter(p => p);

        if (teams.length < 2) {
            setError('Please enter at least 2 teams.');
            return;
        }
        if (players.length < 1) {
            setError('Please enter at least 1 player.');
            return;
        }
        if (budget <= 0) {
            setError('Budget must be greater than 0.');
            return;
        }

        onComplete({ teams, players, budget: Number(budget), basePrice: Number(basePrice) });
    };

    return (
        <Card>
            <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: '1.5rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 'bold' }}>Teams (one per line or comma separated)</label>
                    <textarea
                        value={teamInput}
                        onChange={(e) => setTeamInput(e.target.value)}
                        placeholder="e.g. Warriors, Titans, Kings"
                        className="custom-textarea"
                        style={{
                            width: '100%',
                            minHeight: '80px',
                            padding: '12px',
                            borderRadius: '8px',
                            border: '1px solid var(--glass-border)',
                            backgroundColor: 'var(--surface-light)',
                            color: 'var(--text-primary)',
                            fontSize: '1rem',
                            resize: 'vertical'
                        }}
                    />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <Input
                        label="Starting Budget (Purse)"
                        type="number"
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                    />
                    <Input
                        label="Min Base Price"
                        type="number"
                        value={basePrice}
                        onChange={(e) => setBasePrice(e.target.value)}
                    />
                </div>

                <div style={{ marginBottom: '1.5rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 'bold' }}>Player pool (one per line or comma separated)</label>
                    <textarea
                        value={playerInput}
                        onChange={(e) => setPlayerInput(e.target.value)}
                        placeholder="e.g. Virat, Rohit, Dhoni, Rahul..."
                        style={{
                            width: '100%',
                            minHeight: '150px',
                            padding: '12px',
                            borderRadius: '8px',
                            border: '1px solid var(--glass-border)',
                            backgroundColor: 'var(--surface-light)',
                            color: 'var(--text-primary)',
                            fontSize: '1rem',
                            resize: 'vertical'
                        }}
                    />
                </div>

                {error && <p style={{ color: 'var(--error)', marginBottom: '1rem' }}>{error}</p>}

                <Button type="submit" style={{ width: '100%' }}>Start Auction</Button>
            </form>
        </Card>
    );
};
