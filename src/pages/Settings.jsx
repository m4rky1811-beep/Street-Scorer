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
            const doubleConfirm = window.prompt("To proceed, please type 'RESET' in all caps:");
            if (doubleConfirm !== 'RESET') {
                if (doubleConfirm !== null) alert("Invalid confirmation. Reset cancelled.");
                return;
            }

            try {
                await resetAllData();
                try {
                    localStorage.clear();
                } catch (e) {
                    console.warn("Could not clear localStorage:", e);
                }
                alert("All data has been cleared.");
                if (onResetComplete) onResetComplete();
            } catch (error) {
                alert("Failed to reset data. Please try again.");
                console.error(error);
            }
        }
    };

    const scorerName = localStorage.getItem('scorerName') || 'Guest Scorer';

    return (
        <div className="settings-screen" style={{ animation: 'fadeIn 0.5s ease-out', paddingBottom: '3rem' }}>
            <h2 style={{ marginBottom: '1.5rem' }}>Settings</h2>

            <div style={{ display: 'grid', gap: '1rem' }}>
                {/* 1. My Profile / Scorer Identity */}
                <Card onClick={onEditProfile} style={{ cursor: 'pointer', position: 'relative', overflow: 'hidden', padding: '1.25rem', border: '1px solid var(--glass-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
                        {userProfile?.profilePhotoUrl || user?.photoURL ? (
                            <img
                                src={userProfile?.profilePhotoUrl || user?.photoURL}
                                alt="Profile"
                                style={{ width: '60px', height: '60px', borderRadius: '16px', objectFit: 'cover', border: '2px solid var(--stadium-highlight)' }}
                            />
                        ) : (
                            <div style={{
                                width: '60px',
                                height: '60px',
                                borderRadius: '16px',
                                background: 'linear-gradient(135deg, var(--primary) 0%, var(--accent) 100%)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '1.8rem',
                                color: 'white',
                                fontWeight: 'bold'
                            }}>
                                {(userProfile?.fullName || user?.displayName || scorerName || 'S')[0].toUpperCase()}
                            </div>
                        )}
                        <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
                                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                                    {user ? "My Profile" : "Scorer Name"}
                                </h3>
                                {user && userProfile?.profileCompleted === false && (
                                    <span style={{ background: 'var(--error)', color: 'white', fontSize: '0.55rem', fontWeight: 'bold', padding: '1px 5px', borderRadius: '4px' }}>INCOMPLETE</span>
                                )}
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <span style={{ fontSize: '0.85rem', color: 'var(--stadium-highlight)', fontWeight: 600 }}>
                                    {(() => {
                                        if (!user) return scorerName;

                                        const { playerType, battingStyle, bowlingStyle, fullName } = userProfile || {};

                                        if (playerType) {
                                            const typeLabel = playerType.charAt(0).toUpperCase() + playerType.slice(1);
                                            const bat = battingStyle ? battingStyle.split('-')[0] : '';
                                            const bowl = bowlingStyle ? bowlingStyle.split(' ')[0] : '';

                                            if (playerType === 'all-rounder') {
                                                return `${bat || 'Right'} Hand All-Rounder`;
                                            } else if (playerType === 'batsman') {
                                                return `${bat || 'Right'} Hand Batsman`;
                                            } else if (playerType === 'bowler') {
                                                return `${bowl || 'Right'} Arm Bowler`;
                                            }
                                        }

                                        return fullName || user.displayName || 'Set Profile';
                                    })()}
                                </span>
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    {user ? (
                                        <>
<<<<<<< HEAD
                                            {userProfile?.mobileNumber && (
                                                <span>{userProfile.mobileNumber}</span>
                                            )}
                                            {userProfile?.mobileNumber && (userProfile?.city || userProfile?.jerseyNumber) && <span> • </span>}
=======
>>>>>>> 25472b2ed2ecb97a486edd982d826beeec1edab6
                                            {userProfile?.city && (
                                                <><span>📍 {userProfile.city}</span></>
                                            )}
                                            {userProfile?.city && userProfile?.jerseyNumber && <span> • </span>}
                                            {userProfile?.jerseyNumber && (
                                                <span>#{userProfile.jerseyNumber}</span>
                                            )}
<<<<<<< HEAD
                                            {!userProfile?.mobileNumber && !userProfile?.city && !userProfile?.jerseyNumber && (
=======
                                            {!userProfile?.city && !userProfile?.jerseyNumber && (
>>>>>>> 25472b2ed2ecb97a486edd982d826beeec1edab6
                                                <span>Cricket Identity</span>
                                            )}
                                        </>
                                    ) : (
                                        <span>Local Device Profile</span>
                                    )}
                                </span>
                            </div>
                        </div>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.3 }}><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </div>
                </Card>

                {/* 2. Account / Login Section */}
                <Card style={{ border: '1px solid var(--glass-border)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--glass-border)' }}>👤</div>
                            <div>
                                <h4 style={{ margin: 0, fontSize: '0.95rem' }}>Account Status</h4>
                                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                                    {user ? `Securely synced to ${user.email}` : (
                                        <>
                                            Your data is stored only on this device.<br />
                                            Sign in to sync across devices.
                                        </>
                                    )}
                                </p>
                            </div>
                        </div>

                        {!user ? (
                            <button
                                onClick={handleLogin}
                                style={{
                                    background: 'white',
                                    color: '#000',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '12px',
                                    padding: '12px',
                                    borderRadius: '12px',
                                    border: '1px solid #e0e0e0',
                                    fontWeight: 'bold',
                                    fontSize: '0.9rem',
                                    cursor: 'pointer',
                                    boxShadow: '0 2px 4px rgba(0,0,0,0.05)'
                                }}
                            >
                                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="18" height="18" alt="Google" />
                                Login with Google
                            </button>
                        ) : (
                            <Button
                                variant="secondary"
                                onClick={handleLogout}
                                style={{ padding: '8px', fontSize: '0.8rem', borderRadius: '10px' }}
                            >
                                Sign Out
                            </Button>
                        )}
                    </div>
                </Card>

                {/* 3. Cloud Sync Section (Only if logged in) */}
                {user && (
                    <Card style={{ border: '1px solid rgba(74, 222, 128, 0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                <div style={{ fontSize: '1.2rem' }}>☁️</div>
                                <div>
                                    <h4 style={{ margin: 0, fontSize: '0.95rem' }}>Cloud Sync</h4>
                                    <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                        Last Synced: {lastSynced}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={handleSyncNow}
                                disabled={isSyncing}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--stadium-highlight)',
                                    fontWeight: 'bold',
                                    cursor: 'pointer',
                                    opacity: isSyncing ? 0.5 : 1
                                }}
                            >
                                {isSyncing ? 'Syncing...' : 'Sync Now'}
                            </button>
                        </div>
                    </Card>
                )}

                {/* 4. Enable Animations */}
                <Card style={{ border: '1px solid var(--glass-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ fontSize: '1.2rem' }}>✨</div>
                            <div>
                                <h4 style={{ margin: 0, fontSize: '0.95rem' }}>Enable Animations</h4>
                                <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                    Smooth transitions and scoring effects
                                </p>
                            </div>
                        </div>
                        <div
                            onClick={() => onToggleAnimations(!animationsEnabled)}
                            style={{
                                width: '44px',
                                height: '24px',
                                background: animationsEnabled ? 'var(--stadium-highlight)' : 'rgba(255,255,255,0.1)',
                                borderRadius: '12px',
                                position: 'relative',
                                cursor: 'pointer',
                                transition: 'all 0.3s'
                            }}
                        >
                            <div style={{
                                width: '20px',
                                height: '20px',
                                background: 'white',
                                borderRadius: '50%',
                                position: 'absolute',
                                top: '2px',
                                left: animationsEnabled ? '22px' : '2px',
                                transition: 'all 0.3s'
                            }} />
                        </div>
                    </div>
                </Card>

                {/* 5. Danger Zone */}
                <div style={{ marginTop: '2.5rem' }}>
                    <p style={{ margin: '0 0 10px 5px', fontSize: '0.75rem', fontWeight: 800, color: 'var(--error)', letterSpacing: '1px', textTransform: 'uppercase' }}>Danger Zone</p>
                    <Card style={{ border: '1px solid rgba(239, 68, 68, 0.2)', background: 'rgba(239, 68, 68, 0.02)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                                <h4 style={{ margin: 0, fontSize: '0.95rem', color: 'var(--error)' }}>Reset All Data</h4>
                                <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Permanently delete all matches and players</p>
                            </div>
                            <Button
                                variant="danger"
                                onClick={handleReset}
                                style={{ padding: '8px 16px', fontSize: '0.8rem' }}
                            >
                                Reset Data
                            </Button>
                        </div>
                    </Card>
                </div>
            </div>

            <div style={{ marginTop: '3rem', textAlign: 'center', opacity: 0.4 }}>
                <p style={{ margin: 0, fontSize: '0.7rem', fontWeight: 600 }}>StreetScorer v1.3.0</p>
            </div>
        </div>
    );
};
