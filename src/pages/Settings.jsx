import React, { useState } from 'react';
import { Card, Button, ConfirmDialog } from '../components/Common';
import { useToast } from '../components/Feedback';
import { PhoneLoginModal } from '../components/PhoneLoginModal';
import { resetAllData, mergeUserData } from '../utils/db';
import { signInWithGoogle, logOut } from '../utils/authService';
import { pullUserData } from '../utils/syncService';
import { trackEvent, ANALYTICS_EVENTS } from '../utils/analytics';
import { useTheme, THEME_STORAGE_KEY } from '../context/ThemeContext';

export const Settings = ({ user, userProfile, onEditProfile, animationsEnabled, onToggleAnimations, onResetComplete, onSignedOut }) => {
    const [isSyncing, setIsSyncing] = useState(false);
    const [lastSynced, setLastSynced] = useState(() => localStorage.getItem('lastSyncedTime') || 'Never');
    const [phoneLoginOpen, setPhoneLoginOpen] = useState(false);
    const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [resetStage, setResetStage] = useState(null);
    const [isResetting, setIsResetting] = useState(false);
    const { showToast } = useToast();
    const { theme, setTheme } = useTheme();

    const handleLogin = async () => {
        try {
            await signInWithGoogle();
            trackEvent(ANALYTICS_EVENTS.LOGIN_SUCCESS);
        } catch (error) {
            console.error(error);
            showToast("Sign-in failed. Please try again.", 'error');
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
                showToast("Data synced successfully!", 'success');
            }
        } catch (error) {
            console.error("Manual sync error:", error);
            showToast("Sync failed. Check your connection.", 'error');
        } finally {
            setIsSyncing(false);
        }
    };

    const handleLogout = () => {
        setLogoutConfirmOpen(true);
    };

    const confirmLogout = async () => {
        setIsLoggingOut(true);
        try {
            await logOut();
            trackEvent(ANALYTICS_EVENTS.LOGOUT);
            setLogoutConfirmOpen(false);
            onSignedOut?.();
        } catch (error) {
            console.error(error);
            showToast("Logout failed.", 'error');
        } finally {
            setIsLoggingOut(false);
        }
    };

    const handleReset = () => {
        setResetStage('confirm');
    };

    const confirmResetData = async () => {
        setIsResetting(true);
        try {
            await resetAllData();
            try {
                const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
                localStorage.clear();
                if (savedTheme === 'light' || savedTheme === 'dark') {
                    localStorage.setItem(THEME_STORAGE_KEY, savedTheme);
                }
            } catch (e) {
                console.warn("Could not clear localStorage:", e);
            }
            setResetStage(null);
            showToast("All data has been cleared.", 'success');
            if (onResetComplete) onResetComplete();
        } catch (error) {
            showToast("Failed to reset data. Please try again.", 'error');
            console.error(error);
        } finally {
            setIsResetting(false);
        }
    };

    const scorerName = localStorage.getItem('scorerName') || 'Guest Scorer';

    return (
        <div className="settings-screen" style={{ animation: 'fadeIn 0.5s ease-out', paddingBottom: '3rem' }}>
            <h2 style={{ marginBottom: '1.5rem' }}>Settings</h2>

            <div style={{ display: 'grid', gap: '1rem' }}>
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

                                        if (playerType === 'all-rounder') return `${battingStyle ? battingStyle.split('-')[0] : 'Right'} Hand All-Rounder`;
                                        if (playerType === 'batsman') return `${battingStyle ? battingStyle.split('-')[0] : 'Right'} Hand Batsman`;
                                        if (playerType === 'bowler') return `${bowlingStyle ? bowlingStyle.split(' ')[0] : 'Right'} Arm Bowler`;

                                        return fullName || user.displayName || 'Set Profile';
                                    })()}
                                </span>
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    {user ? (
                                        <>
                                            {userProfile?.mobileNumber && <span>{userProfile.mobileNumber}</span>}
                                            {userProfile?.mobileNumber && (userProfile?.city || userProfile?.jerseyNumber) && <span> • </span>}
                                            {userProfile?.city && <span>📍 {userProfile.city}</span>}
                                            {userProfile?.city && userProfile?.jerseyNumber && <span> • </span>}
                                            {userProfile?.jerseyNumber && <span>#{userProfile.jerseyNumber}</span>}
                                            {!userProfile?.mobileNumber && !userProfile?.city && !userProfile?.jerseyNumber && <span>Cricket Identity</span>}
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
                            <>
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
                            <Button variant="secondary" onClick={() => setPhoneLoginOpen(true)} style={{ padding: '12px', borderRadius: '12px' }}>
                                Login with Phone
                            </Button>
                            </>
                        ) : (
                            <Button variant="secondary" onClick={handleLogout} style={{ padding: '8px', fontSize: '0.8rem', borderRadius: '10px' }}>
                                Sign Out
                            </Button>
                        )}
                    </div>
                </Card>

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

                <Card style={{ border: '1px solid var(--glass-border)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ fontSize: '1.2rem' }}>{theme === 'dark' ? '🌙' : '☀️'}</div>
                            <div>
                                <h4 style={{ margin: 0, fontSize: '0.95rem' }}>Appearance / Theme</h4>
                                <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                    Choose Light or Dark mode across the app
                                </p>
                            </div>
                        </div>
                        <div role="radiogroup" aria-label="Theme selection" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            {[
                                { value: 'light', label: '☀️ Light Mode' },
                                { value: 'dark', label: '🌙 Dark Mode' }
                            ].map(option => {
                                const isSelected = theme === option.value;
                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        role="radio"
                                        aria-checked={isSelected}
                                        onClick={() => setTheme(option.value)}
                                        style={{
                                            padding: '10px 12px',
                                            borderRadius: '10px',
                                            border: isSelected ? '2px solid var(--selected-text)' : '1px solid var(--border-subtle)',
                                            background: isSelected ? 'var(--selected-bg)' : 'var(--bg-surface-muted)',
                                            color: isSelected ? 'var(--selected-text)' : 'var(--text-primary)',
                                            fontWeight: 700,
                                            fontSize: '0.85rem',
                                            cursor: 'pointer',
                                            transition: 'all 0.2s ease'
                                        }}
                                    >
                                        {option.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </Card>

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

                <div style={{ marginTop: '2.5rem' }}>
                    <p style={{ margin: '0 0 10px 5px', fontSize: '0.75rem', fontWeight: 800, color: 'var(--error)', letterSpacing: '1px', textTransform: 'uppercase' }}>Danger Zone</p>
                    <Card style={{ border: '1px solid rgba(239, 68, 68, 0.2)', background: 'rgba(239, 68, 68, 0.02)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                                <h4 style={{ margin: 0, fontSize: '0.95rem', color: 'var(--error)' }}>Reset All Data</h4>
                                <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Permanently delete all matches and players</p>
                            </div>
                            <Button variant="danger" onClick={handleReset} style={{ padding: '8px 16px', fontSize: '0.8rem' }}>
                                Reset Data
                            </Button>
                        </div>
                    </Card>
                </div>
            </div>

            {phoneLoginOpen && <PhoneLoginModal onClose={() => setPhoneLoginOpen(false)} onSuccess={() => {
                setPhoneLoginOpen(false);
                trackEvent(ANALYTICS_EVENTS.LOGIN_SUCCESS, { method: 'phone' });
            }} />}

            <ConfirmDialog
                isOpen={logoutConfirmOpen}
                title="Sign Out"
                message="Are you sure you want to sign out? Your records will remain on this device."
                confirmLabel="Sign Out"
                variant="destructive"
                isProcessing={isLoggingOut}
                onCancel={() => setLogoutConfirmOpen(false)}
                onConfirm={confirmLogout}
            />

            <ConfirmDialog
                isOpen={resetStage === 'confirm'}
                title="Reset All Data"
                message="CRITICAL: This will delete ALL teams, matches, and history. This action cannot be undone. Are you absolutely sure?"
                confirmLabel="Continue"
                variant="destructive"
                onCancel={() => setResetStage(null)}
                onConfirm={() => setResetStage('typed')}
            />

            <ConfirmDialog
                isOpen={resetStage === 'typed'}
                title="Final Reset Confirmation"
                message="This will permanently erase all local data on this device. Type RESET in all caps to proceed."
                confirmLabel="Reset All Data"
                variant="destructive"
                requiredText="RESET"
                inputLabel="Type RESET to confirm"
                inputPlaceholder="RESET"
                isProcessing={isResetting}
                onCancel={() => setResetStage(null)}
                onConfirm={confirmResetData}
            />

            <div style={{ marginTop: '3rem', textAlign: 'center', opacity: 0.4 }}>
                <p style={{ margin: 0, fontSize: '0.7rem', fontWeight: 600 }}>StreetScorer v1.3.0</p>
            </div>
        </div>
    );
};
