import React, { useState } from 'react';
import { Button } from '../components/Common';
import { PhoneLoginModal } from '../components/PhoneLoginModal';
import { signInWithGoogle } from '../utils/authService';
import { useBackHandler } from '../utils/backNavigation';

export const Onboarding = ({ onComplete }) => {
    const [phoneLoginOpen, setPhoneLoginOpen] = useState(false);
    useBackHandler(phoneLoginOpen, () => {
        setPhoneLoginOpen(false);
        return true;
    });
    const handleGoogleLogin = async () => {
        try {
            await signInWithGoogle();
            onComplete();
        } catch (error) {
            console.error("Onboarding: Google login failed", error);
            // Fallback to guest if login fails completely
            onComplete();
        }
    };

    const handlePhoneLogin = () => setPhoneLoginOpen(true);

    const handleGuest = () => {
        onComplete();
    };

    return (
        <>
        <div className="onboarding-overlay" style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'var(--bg-dark)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end'
        }}>
            {/* Dynamic Background Overlay */}
            <div style={{
                position: 'absolute',
                inset: 0,
                background: 'radial-gradient(circle at top right, var(--primary) 0%, transparent 70%), radial-gradient(circle at bottom left, var(--accent) 0%, transparent 70%)',
                opacity: 0.15,
                zIndex: -1
            }} />

            {/* Gradient Mask for Readability */}
            <div style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(to bottom, transparent 0%, rgba(10, 10, 12, 0.8) 50%, var(--bg-dark) 100%)',
                zIndex: -1
            }} />

            <div className="onboarding-content" style={{
                padding: '2.5rem 1.5rem 3.5rem',
                textAlign: 'center',
                animation: 'slideUpOnboarding 0.8s cubic-bezier(0.16, 1, 0.3, 1)'
            }}>
                <div style={{ marginBottom: '2rem' }}>
                    <h1 style={{
                        fontSize: '2.4rem',
                        fontWeight: 900,
                        marginBottom: '0.8rem',
                        background: 'linear-gradient(135deg, #fff 0%, #a0a0a0 100%)',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                        letterSpacing: '-1px'
                    }}>
                        StreetScorer
                    </h1>
                    <p style={{
                        color: 'rgba(255,255,255,0.7)',
                        fontSize: '1rem',
                        lineHeight: 1.5,
                        maxWidth: '280px',
                        margin: '0 auto'
                    }}>
                        Track player careers. Sync matches across devices. Never lose your data.
                    </p>
                </div>

                <div style={{ display: 'grid', gap: '0.8rem', width: '100%', maxWidth: '320px', margin: '0 auto' }}>
                    <Button
                        onClick={handlePhoneLogin}
                        style={{
                            background: '#39FF14',
                            color: '#111827',
                            padding: '16px',
                            fontSize: '1rem',
                            fontWeight: 'bold',
                            border: 'none',
                            borderRadius: '14px'
                        }}
                    >
                        Continue with Phone
                    </Button>

                    <Button
                        variant="secondary"
                        onClick={handleGoogleLogin}
                        style={{
                            background: 'rgba(255,255,255,0.08)',
                            padding: '14px',
                            fontSize: '0.95rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '12px',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '14px'
                        }}
                    >
                        <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="18" height="18" alt="Google" />
                        Continue with Google
                    </Button>

                    <Button
                        variant="secondary"
                        onClick={handleGuest}
                        style={{
                            marginTop: '0.5rem',
                            padding: '10px',
                            fontSize: '0.85rem',
                            color: 'rgba(255,255,255,0.5)',
                            background: 'transparent',
                            border: 'none'
                        }}
                    >
                        Continue as Guest
                    </Button>
                </div>

                <div style={{ marginTop: '2.5rem' }}>
                    <p style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.3)' }}>
                        Guest data stays on this device.
                    </p>
                </div>
            </div>

            <style>{`
                @keyframes slideUpOnboarding {
                    from { transform: translateY(100px); opacity: 0; }
                    to { transform: translateY(0); opacity: 1; }
                }
            `}</style>
        </div>
        {phoneLoginOpen && <PhoneLoginModal onClose={() => setPhoneLoginOpen(false)} onSuccess={onComplete} />}
        </>
    );
};
