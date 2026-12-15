import React, { useState } from 'react';
import { createEmailAccount, saveSignupDetails, sendPasswordReset, signInWithEmail, signInWithGoogle } from '../utils/authService';
import { useBackHandler } from '../utils/backNavigation';

export const SignIn = ({ onComplete, onJoinWithCode, onContinueAsGuest, fullScreen = false }) => {
    const [isCreatingAccount, setIsCreatingAccount] = useState(false);
    const [fullName, setFullName] = useState('');
    const [dob, setDob] = useState('');
    const [mobileNumber, setMobileNumber] = useState('');
    const [city, setCity] = useState('');
    const [playerType, setPlayerType] = useState('');
    const [battingStyle, setBattingStyle] = useState('');
    const [bowlingStyle, setBowlingStyle] = useState('');
    const [jerseyNumber, setJerseyNumber] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [showJoinCode, setShowJoinCode] = useState(false);
    const [joinCode, setJoinCode] = useState('');

    useBackHandler(Boolean(showJoinCode || isCreatingAccount), () => {
        if (showJoinCode) {
            setShowJoinCode(false);
            return true;
        }
        if (isCreatingAccount) {
            setIsCreatingAccount(false);
            return true;
        }
        return false;
    });

    const handleSubmit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        setNotice('');
        try {
            if (isCreatingAccount) await createEmailAccount(email.trim(), password, fullName.trim(), { dob, mobileNumber, city, playerType, battingStyle, bowlingStyle, jerseyNumber });
            else await signInWithEmail(email.trim(), password);
            onComplete?.();
        } catch (authError) {
            console.error('Email authentication failed:', authError);
            setError(getAuthErrorMessage(authError, isCreatingAccount));
        } finally {
            setBusy(false);
        }
    };

    const handleGoogleSignIn = async () => {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const googleUser = await signInWithGoogle();
            if (isCreatingAccount && googleUser) await saveSignupDetails(googleUser, { fullName: googleUser.displayName || fullName, dob, mobileNumber, city, playerType, battingStyle, bowlingStyle, jerseyNumber });
            onComplete?.();
        } catch (authError) {
            console.error('Sign in with Google failed:', authError);
            setError('Google sign-in could not be completed. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const handlePasswordReset = async () => {
        setError('');
        setNotice('');
        if (!email.trim()) {
            setError('Enter your email address first, then select “Forgot password?”.');
            return;
        }
        setBusy(true);
        try {
            await sendPasswordReset(email.trim());
            setNotice('Password reset instructions have been sent to your email.');
        } catch (authError) {
            setError(getAuthErrorMessage(authError, false));
        } finally {
            setBusy(false);
        }
    };

    const handleJoinCode = (event) => {
        event.preventDefault();
        setError('');
        const parsedInvite = parseInviteCode(joinCode);
        if (!parsedInvite) {
            setError('Enter a valid team invite link or code in the format teamID:token.');
            return;
        }
        onJoinWithCode?.(parsedInvite);
    };

    return (
        <main style={fullScreen ? pageStyle : inlinePageStyle}>
            <div style={brandStyle}>
                <div style={brandIconStyle} aria-hidden="true">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 17.5 14.5 7l2.5 2.5L6.5 20H4z" /><path d="m13 8.5 2.5 2.5M18 5l1-1m1 5 1-1" /><circle cx="6" cy="6" r="2" /></svg>
                </div>
                <h1 style={{ margin: '0 0 .3rem', fontSize: '1.45rem', letterSpacing: '-.03em' }}>StreetScorer</h1>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '.9rem' }}>Score every match, from gully to league</p>
            </div>

            <section style={cardStyle} aria-labelledby="sign-in-title">
                <h2 id="sign-in-title" style={{ margin: '0 0 .35rem', fontSize: '1.05rem', color: 'var(--text-primary)' }}>{isCreatingAccount ? 'Create your account' : 'Sign in'}</h2>
                <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)', fontSize: '.84rem', lineHeight: 1.5 }}>
                    {isCreatingAccount ? 'Start scoring matches and saving live stats.' : 'Save matches, sync live scorecards, and track stats.'}
                </p>

                {onContinueAsGuest && (
                    <div style={{ marginBottom: 12 }}>
                        <button
                            type="button"
                            onClick={onContinueAsGuest}
                            disabled={busy}
                            style={{ ...secondaryButtonStyle, border: '1px solid var(--border-subtle)', color: 'var(--selected-text)' }}
                        >
                            Continue as Guest (Quick Match)
                        </button>
                    </div>
                )}

                <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 10 }}>
                    {isCreatingAccount && <>
                        <label htmlFor="signin-full-name" style={labelStyle}>Full name</label>
                        <input id="signin-full-name" type="text" autoComplete="name" placeholder="Your full name" value={fullName} onChange={event => setFullName(event.target.value)} required style={inputStyle} />
                        <label htmlFor="signup-dob" style={labelStyle}>Date of birth</label>
                        <input id="signup-dob" type="date" value={dob} onChange={event => setDob(event.target.value)} style={inputStyle} />
                        <label htmlFor="signup-mobile" style={labelStyle}>Mobile number</label>
                        <input id="signup-mobile" type="tel" inputMode="numeric" placeholder="10-digit mobile number" value={mobileNumber} onChange={event => setMobileNumber(event.target.value)} style={inputStyle} />
                        <label htmlFor="signup-city" style={labelStyle}>City</label>
                        <input id="signup-city" type="text" placeholder="Your city" value={city} onChange={event => setCity(event.target.value)} style={inputStyle} />
                        <label htmlFor="signup-player-type" style={labelStyle}>Cricket role</label>
                        <select id="signup-player-type" value={playerType} onChange={event => setPlayerType(event.target.value)} style={inputStyle}>
                            <option value="">Select role</option><option value="batsman">Batsman</option><option value="bowler">Bowler</option><option value="all-rounder">All-rounder</option>
                        </select>
                        <label htmlFor="signup-batting" style={labelStyle}>Batting style</label>
                        <select id="signup-batting" value={battingStyle} onChange={event => setBattingStyle(event.target.value)} style={inputStyle}>
                            <option value="">Select</option><option value="Right-hand">Right-hand</option><option value="Left-hand">Left-hand</option>
                        </select>
                        <label htmlFor="signup-bowling" style={labelStyle}>Bowling style</label>
                        <select id="signup-bowling" value={bowlingStyle} onChange={event => setBowlingStyle(event.target.value)} style={inputStyle}>
                            <option value="">Select</option><option value="Right-arm Fast">Right-arm Fast</option><option value="Right-arm Medium">Right-arm Medium</option><option value="Right-arm Spin">Right-arm Spin</option><option value="Left-arm Fast">Left-arm Fast</option><option value="Left-arm Medium">Left-arm Medium</option><option value="Left-arm Spin">Left-arm Spin</option>
                        </select>
                        <label htmlFor="signup-jersey" style={labelStyle}>Jersey number</label>
                        <input id="signup-jersey" type="number" min="0" placeholder="e.g. 7" value={jerseyNumber} onChange={event => setJerseyNumber(event.target.value)} style={inputStyle} />
                    </>}
                    <label htmlFor="signin-email" style={labelStyle}>Email</label>
                    <input id="signin-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={event => setEmail(event.target.value)} required style={inputStyle} />

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 1 }}>
                        <label htmlFor="signin-password" style={labelStyle}>Password</label>
                        {!isCreatingAccount && <button type="button" onClick={handlePasswordReset} disabled={busy} style={textActionStyle}>Forgot password?</button>}
                    </div>
                    <div style={{ position: 'relative' }}>
                        <input id="signin-password" type={showPassword ? 'text' : 'password'} autoComplete={isCreatingAccount ? 'new-password' : 'current-password'} placeholder={isCreatingAccount ? 'At least 8 characters' : 'Enter password'} value={password} onChange={event => setPassword(event.target.value)} minLength={isCreatingAccount ? 8 : 6} required style={{ ...inputStyle, paddingRight: 46 }} />
                        <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} style={eyeButtonStyle}>{showPassword ? 'Hide' : 'Show'}</button>
                    </div>
                    {isCreatingAccount && <span style={{ color: 'var(--text-secondary)', fontSize: '.73rem' }}>Use at least 8 characters.</span>}

                    <button type="submit" disabled={busy} style={primaryButtonStyle}>{busy ? 'Please wait…' : isCreatingAccount ? 'Create account' : 'Sign in'}</button>
                </form>

                {error && <p role="alert" style={messageErrorStyle}>{error}</p>}
                {notice && <p role="status" style={messageNoticeStyle}>{notice}</p>}

                <div style={dividerStyle}><span style={dividerLineStyle} />or<span style={dividerLineStyle} /></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8, width: '100%' }}>
                    <button type="button" onClick={handleGoogleSignIn} disabled={busy} style={googleButtonStyle}>
                        <span style={googleButtonContentStyle}>
                            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="18" height="18" alt="" />
                            <span>Continue with Google</span>
                        </span>
                    </button>
                    <button type="button" onClick={() => { setShowJoinCode(value => !value); setError(''); }} style={secondaryButtonStyle}>▦ &nbsp; Join with match code</button>
                </div>

                {showJoinCode && <form onSubmit={handleJoinCode} style={{ display: 'grid', gap: 9, marginTop: 10 }}>
                    <label htmlFor="join-match-code" style={labelStyle}>Team invite link or code</label>
                    <input id="join-match-code" value={joinCode} onChange={event => setJoinCode(event.target.value)} placeholder="Paste invite link or teamID:token" required style={inputStyle} />
                    <button type="submit" style={secondaryButtonStyle}>Continue to team</button>
                </form>}
            </section>

            <div style={signupFooterStyle}>
                {isCreatingAccount ? 'Already have an account? ' : 'New here? '}
                <button type="button" onClick={() => { setIsCreatingAccount(value => !value); setError(''); setNotice(''); }} style={footerLinkStyle}>
                    {isCreatingAccount ? 'Sign in' : 'Create an account'}
                </button>
            </div>
        </main>
    );
};

const parseInviteCode = value => {
    const input = value.trim();
    try {
        const url = new URL(input);
        const teamId = url.searchParams.get('teamId') || url.searchParams.get('join');
        const token = url.searchParams.get('token');
        return teamId && token ? { teamId, token } : null;
    } catch {
        const [teamId, token, ...extra] = input.split(':');
        return teamId && token && extra.length === 0 ? { teamId: teamId.trim(), token: token.trim() } : null;
    }
};

const getAuthErrorMessage = (error, creatingAccount) => {
    switch (error?.code) {
        case 'auth/email-already-in-use': return 'An account with this email already exists. Sign in instead.';
        case 'auth/invalid-email': return 'Enter a valid email address.';
        case 'auth/weak-password': return 'Choose a password with at least 8 characters.';
        case 'auth/user-not-found':
        case 'auth/invalid-credential':
        case 'auth/wrong-password': return 'Email or password is incorrect.';
        case 'auth/too-many-requests': return 'Too many attempts. Please wait and try again.';
        case 'auth/operation-not-allowed': return `Email and password sign-in is not enabled for this app. Enable it in Firebase Authentication${creatingAccount ? ' to create an account' : ''}.`;
        default: return 'We could not complete sign-in. Please check your details and try again.';
    }
};

const pageStyle = { position: 'fixed', inset: 0, zIndex: 5000, overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', gap: 12, padding: '18px 16px 24px', boxSizing: 'border-box', background: 'var(--auth-page-bg, #f7f8f4)', color: 'var(--text-primary)', fontFamily: 'inherit' };
const inlinePageStyle = { minHeight: '75vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: '28px 16px', boxSizing: 'border-box', background: 'var(--auth-page-bg, #f7f8f4)', color: 'var(--text-primary)', fontFamily: 'inherit' };
const brandStyle = { width: '100%', maxWidth: 410, textAlign: 'center', padding: '0 16px 2px', boxSizing: 'border-box' };
const brandIconStyle = { width: 48, height: 48, display: 'grid', placeItems: 'center', margin: '0 auto 8px', borderRadius: 14, color: '#fff', background: 'var(--primary)' };
const cardStyle = { width: '100%', maxWidth: 640, padding: '20px 26px', borderRadius: 19, background: 'var(--card-bg)', border: '1px solid var(--border-subtle)', boxShadow: 'var(--auth-card-shadow, 0 12px 36px rgba(21,35,25,.07))', boxSizing: 'border-box', color: 'var(--text-primary)' };
const labelStyle = { color: 'var(--text-primary)', fontSize: '.78rem', fontWeight: 700 };
const inputStyle = { width: '100%', minHeight: 48, boxSizing: 'border-box', padding: '0 14px', border: '1px solid var(--border-subtle)', borderRadius: 12, outlineColor: 'var(--primary)', background: 'var(--auth-input-bg, #f1f3ef)', color: 'var(--text-primary)', fontSize: '.86rem' };
const textActionStyle = { padding: 0, border: 0, background: 'transparent', color: 'var(--selected-text)', fontSize: '.75rem', fontWeight: 700, cursor: 'pointer' };
const eyeButtonStyle = { position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', padding: 4, border: 0, background: 'transparent', color: 'var(--text-secondary)', fontSize: '.72rem', fontWeight: 700, cursor: 'pointer' };
const primaryButtonStyle = { minHeight: 48, marginTop: 2, border: 0, borderRadius: 12, background: 'var(--secondary)', color: 'var(--btn-primary-text)', fontSize: '.88rem', fontWeight: 700, cursor: 'pointer' };
const dividerStyle = { display: 'flex', alignItems: 'center', gap: 10, margin: '14px 0', color: 'var(--text-secondary)', fontSize: '.78rem' };
const dividerLineStyle = { flex: 1, height: 1, background: 'var(--border-subtle)' };
const googleButtonStyle = { width: '100%', minWidth: 0, minHeight: 44, justifySelf: 'stretch', alignSelf: 'stretch', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, borderRadius: 12, background: 'var(--auth-btn-muted-bg, #e9ece7)', color: 'var(--text-primary)', fontSize: '.84rem', fontWeight: 700, cursor: 'pointer' };
const googleButtonContentStyle = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 9, margin: '0 auto', whiteSpace: 'nowrap' };
const secondaryButtonStyle = { minHeight: 41, width: '100%', minWidth: 0, justifySelf: 'stretch', alignSelf: 'stretch', boxSizing: 'border-box', border: 0, borderRadius: 12, background: 'var(--auth-btn-secondary-bg, #eef0ec)', color: 'var(--text-primary)', fontSize: '.8rem', fontWeight: 700, cursor: 'pointer', textAlign: 'center' };
const messageErrorStyle = { margin: '10px 0 0', color: 'var(--error)', fontSize: '.78rem', lineHeight: 1.4 };
const messageNoticeStyle = { margin: '10px 0 0', color: 'var(--success)', fontSize: '.78rem', lineHeight: 1.4 };
const signupFooterStyle = { width: '100%', maxWidth: 410, textAlign: 'center', padding: '0 12px', color: 'var(--text-primary)', fontSize: '.8rem' };
const footerLinkStyle = { padding: 0, border: 0, background: 'transparent', color: 'var(--selected-text)', fontWeight: 800, cursor: 'pointer', font: 'inherit' };
