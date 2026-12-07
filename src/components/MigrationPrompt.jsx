import React, { useState, useEffect } from 'react';
import { Card, Button } from './Common';
import { useToast } from './Feedback';
import { playersDB, getGuestUnlinkedData, migrateGuestDataToAccount } from '../utils/db';
import { processSyncQueue } from '../utils/syncQueue';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

/**
 * Prompt to handle guest-to-login data ownership transition.
 * Copies unowned guest records from `StreetScorerDB` into the active user's DB
 * and optionally lets the user explicitly claim one unlinked guest player profile.
 */
export const MigrationPrompt = ({ user, userProfile, onComplete }) => {
    const [isMigrating, setIsMigrating] = useState(false);
    const [guestPlayers, setGuestPlayers] = useState([]);
    const [selectedPlayerId, setSelectedPlayerId] = useState('');
    const { showToast } = useToast();

    useEffect(() => {
        let mounted = true;
        const loadGuestPlayers = async () => {
            try {
                if (userProfile?.linkedPlayerId) return;
                const existingLinked = await playersDB.getByUserUid(user.uid);
                if (existingLinked) return;

                const guestData = await getGuestUnlinkedData();
                if (mounted) {
                    setGuestPlayers(guestData.players || []);
                }
            } catch (err) {
                console.warn("Failed to load guest players for migration:", err);
            }
        };
        loadGuestPlayers();
        return () => { mounted = false; };
    }, [user?.uid, userProfile?.linkedPlayerId]);

    const handleLinkData = async () => {
        setIsMigrating(true);
        try {
            const result = await migrateGuestDataToAccount(user.uid, selectedPlayerId || null);
            if (!result?.ok) {
                showToast("Migration was interrupted because the active account changed. Please try again.", 'warning');
                onComplete(null, 'interrupted');
                return;
            }

            if (result.claimedPlayerId) {
                await setDoc(doc(db, 'users', user.uid), {
                    uid: user.uid,
                    linkedPlayerId: result.claimedPlayerId,
                    updatedAt: serverTimestamp()
                }, { merge: true });
            }

            processSyncQueue();
            showToast("Data linked and mirrored to cloud successfully!", 'success');
            onComplete(result.claimedPlayerId, 'migrated');
        } catch (error) {
            console.error("Local migration error:", error);
            showToast("An error occurred while linking data. Some records might not have been updated.", 'error');
            onComplete(null, 'interrupted');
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
                    {guestPlayers.length > 0 && !userProfile?.linkedPlayerId && (
                        <div style={{ textAlign: 'left' }}>
                            <label htmlFor="migration-claim-player" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                                Link one guest player as your profile (optional)
                            </label>
                            <select
                                id="migration-claim-player"
                                className="form-control form-control--dark"
                                value={selectedPlayerId}
                                onChange={(e) => setSelectedPlayerId(e.target.value)}
                                disabled={isMigrating}
                                style={{ width: '100%', padding: '10px', borderRadius: '8px' }}
                            >
                                <option value="">Don't link a player profile yet</option>
                                {guestPlayers.map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    <Button
                        onClick={handleLinkData}
                        disabled={isMigrating}
                        style={{ backgroundColor: 'var(--primary)', padding: '16px', fontWeight: 'bold' }}
                    >
                        {isMigrating ? 'Linking My Data...' : 'Yes, Link My Data'}
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={() => onComplete(null, 'dismissed')}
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
