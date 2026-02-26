import React, { useState } from 'react';
import { Card, Button } from '../components/Common';
import { resetAllData, mergeUserData } from '../utils/db';
import { signInWithGoogle, logOut } from '../utils/authService';
import { pullUserData } from '../utils/syncService';
import { trackEvent, ANALYTICS_EVENTS } from '../utils/analytics';

export const Settings = ({ user, userProfile, onEditProfile, animationsEnabled, onToggleAnimations, onResetComplete }) => {
    const [isSyncing, setIsSyncing] = useState(false);
    const [lastSynced, setLastSynced] = useState(() => localStorage.getItem('lastSyncedTime') || 'Never');

    const handleLogin = async () => {
        try {
            await signInWithGoogle();
            trackEvent(ANALYTICS_EVENTS.LOGIN_SUCCESS);
        } catch (error) {
            alert("Sign-in failed. Please try again.");
        }
    };

    const handleSyncNow = async () => {
        if (!user) return;
        setIsSyncing(true);
        try {
            const cloudData = await pullUserData(user);
            if (cloudData) {
                await mergeUserData(cloudData);
                trackEvent(ANALYTICS_EVENTS.SYNC_TRIGGERED, { manual: true });
                const time = new Date().toLocaleString();
                setLastSynced(time);
                localStorage.setItem('lastSyncedTime', time);
                alert("Data synced successfully!");
            }
        } catch (error) {
            console.error("Manual sync error:", error);
            alert("Sync failed. Check your connection.");
        } finally {
            setIsSyncing(false);
        }
    };

    const handleLogout = async () => {
        if (window.confirm("Are you sure you want to sign out? Your records will remain on this device.")) {
            try {
                await logOut();
                trackEvent(ANALYTICS_EVENTS.LOGOUT);
            } catch (error) {
                alert("Logout failed.");
            }
        }
    };

    const handleReset = async () => {
        const confirmReset = window.confirm(
            "CRITICAL: This will delete ALL teams, matches, and history. This action cannot be undone. Are you absolutely sure?"
        );

        if (confirmReset) {
            try {
                await resetAllData();
                try {
                    localStorage.clear();
                } catch (e) {
                    console.warn("Could not clear localStorage:", e);
                }
                // Persist the animation setting even after reset if we want, 
                // but the prompt says "Clear localStorage settings". 
                // I'll clear everything and then re-save the animation setting if it's supposed to stay.
                // However, a "Reset All Data" usually means a clean slate.
                alert("All data has been cleared.");
                if (onResetComplete) onResetComplete();
            } catch (error) {
                alert("Failed to reset data. Please try again.");
                console.error(error);
            }
        }
    };

    return (
        <div className="settings-screen" style={{ animation: 'fadeIn 0.5s ease-out' }}>
            <h2 style={{ marginBottom: '1.5rem' }}>Settings</h2>

            <div style={{ display: 'grid', gap: '1.5rem' }}>
                <Card style={{ border: user ? '1px solid rgba(74, 222, 128, 0.2)' : '1px solid var(--glass-border)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            {user?.photoURL ? (
                                <img src={user.photoURL} alt="Avatar" style={{ width: '40px', height: '40px', borderRadius: '50%' }} />
                            ) : (
                                <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem' }}>👤</div>
                            )}
                            <div>
                                <h4 style={{ margin: 0 }}>{user ? (user.displayName || 'Street Scorer') : 'Guest Account'}</h4>
                                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                    {user ? user.email : "Sign in to backup your data."}
                                </p>
                            </div>
                        </div>

                        {user && (
                            <div style={{
                                padding: '12px',
                                background: 'rgba(255,255,255,0.03)',
                                borderRadius: '8px',
                                border: '1px solid var(--glass-border)'
                            }}>
                                <p style={{ margin: '0 0 8px', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold', textTransform: 'uppercase' }}>Account Profile</p>
                                <div style={{ fontSize: '0.9rem', marginBottom: '4px' }}><b>Provider:</b> {user.providerData?.[0]?.providerId || 'password'}</div>
                                <div style={{ fontSize: '0.9rem' }}><b>User ID:</b> <code style={{ fontSize: '0.7rem', opacity: 0.5 }}>{user.uid.substring(0, 12)}...</code></div>
                            </div>
                        )}

                        {!user ? (
                            <Button
                                onClick={handleLogin}
                                style={{
                                    background: 'var(--primary)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '10px',
                                    padding: '12px'
                                }}
                            >
                                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="18" height="18" alt="Google" />
                                Sign in with Google
                            </Button>
                        ) : (
                            <Button
                                variant="secondary"
                                onClick={handleLogout}
                                style={{ padding: '8px 12px', fontSize: '0.85rem' }}
                            >
                                Sign Out
                            </Button>
                        )}

                        {user && (
                            <div style={{ display: 'grid', gap: '0.8rem', marginTop: '4px' }}>
                                <div style={{
                                    fontSize: '0.7rem',
                                    color: 'var(--stadium-highlight)',
                                    padding: '8px',
                                    background: 'rgba(74, 222, 128, 0.1)',
                                    borderRadius: '6px',
                                    textAlign: 'center',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px'
                                }}>
                                    <span>✅ Cloud Mirroring Active</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', padding: '0 4px' }}>
                                    <span style={{ color: 'var(--text-secondary)' }}>Last Synced: {lastSynced}</span>
                                    <button
                                        onClick={handleSyncNow}
                                        disabled={isSyncing}
                                        style={{
                                            background: 'none',
                                            border: 'none',
                                            color: 'var(--primary)',
                                            fontWeight: 'bold',
                                            cursor: 'pointer',
                                            opacity: isSyncing ? 0.5 : 1
                                        }}
                                    >
                                        {isSyncing ? 'Syncing...' : 'Sync Now'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </Card>

                <Card onClick={onEditProfile} style={{ cursor: 'pointer', position: 'relative', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ fontSize: '1.5rem' }}>👤</div>
                            <div>
                                <h4 style={{ margin: 0 }}>My Cricket Profile</h4>
                                <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                    {userProfile?.profileCompleted ? 'Update your roles and styles' : 'Complete your profile to unlock features'}
                                </p>
                            </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            {user && userProfile?.profileCompleted === false && (
                                <span style={{
                                    background: 'var(--error)',
                                    color: 'white',
                                    fontSize: '0.65rem',
                                    fontWeight: 'bold',
                                    padding: '2px 8px',
                                    borderRadius: '10px',
                                    textTransform: 'uppercase'
                                }}>Action Required</span>
                            )}
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5 }}><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </div>
                    </div>
                </Card>

                <Card>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <h4 style={{ margin: 0 }}>Enable Animations</h4>
                            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                Smooth transitions and scoring effects
                            </p>
                        </div>
                        <label className="switch" style={{
                            position: 'relative',
                            display: 'inline-block',
                            width: '50px',
                            height: '24px'
                        }}>
                            <input
                                type="checkbox"
                                checked={animationsEnabled}
                                onChange={(e) => onToggleAnimations(e.target.checked)}
                                style={{ opacity: 0, width: 0, height: 0 }}
                            />
                            <span className="slider" style={{
                                position: 'absolute',
                                cursor: 'pointer',
                                top: 0, left: 0, right: 0, bottom: 0,
                                backgroundColor: animationsEnabled ? 'var(--primary)' : '#ccc',
                                transition: '0.4s',
                                borderRadius: '24px'
                            }}>
                                <span style={{
                                    position: 'absolute',
                                    content: '""',
                                    height: '18px',
                                    width: '18px',
                                    left: animationsEnabled ? '28px' : '4px',
                                    bottom: '3px',
                                    backgroundColor: 'white',
                                    transition: '0.4s',
                                    borderRadius: '50%'
                                }}></span>
                            </span>
                        </label>
                    </div>
                </Card>

                <Card style={{ border: '1px solid rgba(239, 68, 68, 0.2)', padding: '24px' }}>
                    <h4 style={{ margin: '0 0 12px', color: 'var(--error)' }}>Danger Zone</h4>
                    <p style={{ margin: '0 0 2rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        Deleting data is permanent. Use with caution.
                    </p>
                    <Button
                        onClick={handleReset}
                        style={{
                            backgroundColor: 'rgba(239, 68, 68, 0.05)',
                            color: 'var(--error)',
                            border: '1px solid var(--error)',
                            fontSize: '0.95rem',
                            padding: '16px'
                        }}
                    >
                        🗑️ Reset All Data
                    </Button>
                </Card>

                <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        StreetScorer v1.0.0
                    </p>
                    <p style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.1)', marginTop: '4px' }}>
                        Designed for the streets.
                    </p>
                </div>
            </div>
        </div>
    );
};
