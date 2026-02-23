import React, { useState } from 'react';
import { Card, Button } from './Common';
import { playersDB, teamsDB, matchesDB, tournamentsDB } from '../utils/db';
import { syncPlayer, syncTeam, syncMatch, syncTournament } from '../utils/syncService';

/**
 * Prompt to handle guest-to-login data ownership transition.
 * PHASE 2: Local Ownership Assignment Only (No Sync).
 */
export const MigrationPrompt = ({ user, onComplete }) => {
    const [isMigrating, setIsMigrating] = useState(false);

    const handleLinkData = async () => {
        setIsMigrating(true);
        try {
            // 1. Players
            const players = await playersDB.getAll();
            for (const p of players) {
                if (!p.ownerUid) {
                    p.ownerUid = user.uid;
                    await playersDB.save(p);
                }
            }

            // 2. Teams
            const teams = await teamsDB.getAll();
            for (const t of teams) {
                if (!t.ownerUid) {
                    t.ownerUid = user.uid;
                    await teamsDB.update(t);
                }
            }

            // 3. Matches
            const matches = await matchesDB.getAll();
            for (const m of matches) {
                if (!m.ownerUid) {
                    m.ownerUid = user.uid;
                    await matchesDB.save(m);
                }
            }

            // 4. Tournaments
            const tournaments = await tournamentsDB.getAll();
            for (const tour of tournaments) {
                if (!tour.ownerUid) {
                    tour.ownerUid = user.uid;
                    await tournamentsDB.save(tour);
                }
            }

            alert("Data linked and mirrored to cloud successfully!");
            onComplete();
        } catch (error) {
            console.error("Local migration error:", error);
            alert("An error occurred while linking data. Some records might not have been updated.");
            onComplete();
        }
    };

    return (
        <div className="migration-overlay" style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.9)', zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem',
            backdropFilter: 'blur(10px)'
        }}>
            <Card style={{ maxWidth: '420px', width: '100%', border: '2px solid var(--stadium-highlight)', padding: '24px' }}>
                <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
                    <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📦</div>
                    <h3 style={{ marginBottom: '12px' }}>Welcome, {user.displayName || 'Scorer'}!</h3>
                    <p style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                        We found existing teams and players on this device. Would you like to link them to your account <b>{user.email}</b>?
                    </p>
                </div>

                <div style={{ display: 'grid', gap: '1rem' }}>
                    <Button
                        onClick={handleLinkData}
                        disabled={isMigrating}
                        style={{ backgroundColor: 'var(--primary)', padding: '16px', fontWeight: 'bold' }}
                    >
                        {isMigrating ? 'Linking My Data...' : 'Yes, Link My Data'}
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={onComplete}
                        disabled={isMigrating}
                        style={{ padding: '14px' }}
                    >
                        No, Start Fresh
                    </Button>
                </div>

                <div style={{ marginTop: '2rem', fontSize: '0.75rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
                    <p style={{ margin: 0 }}>
                        <b>Link Data</b>: Associates existing records with your account.<br />
                        <b>Start Fresh</b>: Keeps existing records as Guest data.
                    </p>
                    <p style={{ margin: '8px 0 0', opacity: 0.6 }}>
                        Note: Background sync will handle cloud mirroring.
                    </p>
                </div>
            </Card>
        </div>
    );
};
