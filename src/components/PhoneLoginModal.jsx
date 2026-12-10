import React, { useState } from 'react';
import { Button } from './Common';
import { confirmPhoneCode, requestPhoneCode } from '../utils/authService';

const countryCodes = [
    ['IN', '+91', 'India'], ['US', '+1', 'United States'], ['GB', '+44', 'United Kingdom'],
    ['CA', '+1', 'Canada'], ['AU', '+61', 'Australia'], ['NZ', '+64', 'New Zealand'],
    ['AE', '+971', 'United Arab Emirates'], ['SA', '+966', 'Saudi Arabia'], ['SG', '+65', 'Singapore'],
    ['MY', '+60', 'Malaysia'], ['PK', '+92', 'Pakistan'], ['BD', '+880', 'Bangladesh'],
    ['LK', '+94', 'Sri Lanka'], ['NP', '+977', 'Nepal'], ['ZA', '+27', 'South Africa'],
    ['NG', '+234', 'Nigeria'], ['KE', '+254', 'Kenya'], ['DE', '+49', 'Germany'],
    ['FR', '+33', 'France'], ['IT', '+39', 'Italy'], ['ES', '+34', 'Spain'],
    ['NL', '+31', 'Netherlands'], ['IE', '+353', 'Ireland'], ['BR', '+55', 'Brazil'],
    ['MX', '+52', 'Mexico'], ['JP', '+81', 'Japan'], ['CN', '+86', 'China'],
    ['KR', '+82', 'South Korea'], ['PH', '+63', 'Philippines'], ['ID', '+62', 'Indonesia'],
    ['TH', '+66', 'Thailand'], ['TR', '+90', 'Türkiye'], ['RU', '+7', 'Russia']
];

const phoneErrorMessage = (error) => {
    switch (error?.code) {
        case 'auth/operation-not-allowed':
            return 'Phone sign-in is disabled for this Firebase project. Enable the Phone provider in Firebase Authentication.';
        case 'auth/billing-not-enabled':
            return 'Firebase billing must be enabled for SMS phone verification on this project.';
        case 'auth/unauthorized-domain':
            return 'This website domain is not authorized for Firebase phone sign-in. Add it in Firebase Authentication settings.';
        case 'auth/captcha-check-failed':
        case 'auth/invalid-app-credential':
            return 'App verification failed. Check that this domain is authorized in Firebase and try again.';
        case 'auth/too-many-requests':
            return 'Too many attempts. Please wait before trying again.';
        case 'auth/invalid-phone-number':
            return 'Firebase rejected this phone number. Check the country code and number.';
        case 'auth/quota-exceeded':
            return 'Firebase has temporarily reached its SMS limit. Try again later.';
        default:
            return 'Firebase could not send the code. Check the phone sign-in setup, SMS region policy, and try again.';
    }
};

export const PhoneLoginModal = ({ onClose, onSuccess }) => {
    const [phone, setPhone] = useState('');
    const [countryCode, setCountryCode] = useState('+91');
    const [code, setCode] = useState('');
    const [confirmation, setConfirmation] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const sendCode = async (event) => {
        event.preventDefault();
        setError('');
        const digits = phone.replace(/\D/g, '');
        const internationalPhone = `+${countryCode.replace(/\D/g, '')}${digits}`;
        if (digits.length < 10 || digits.length > 15) {
            setError('Enter a valid phone number, including country code if needed.');
            return;
        }
        setBusy(true);
        try {
            setConfirmation(await requestPhoneCode(internationalPhone, 'phone-login-recaptcha'));
        } catch (err) {
            console.error('Phone login: could not send verification code', err);
            setError(phoneErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const verifyCode = async (event) => {
        event.preventDefault();
        setError('');
        setBusy(true);
        try {
            await confirmPhoneCode(confirmation, code.trim());
            onSuccess?.();
        } catch (err) {
            console.error('Phone login: code verification failed', err);
            setError('That code is invalid or expired. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div role="presentation" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(0,0,0,.72)', display: 'grid', placeItems: 'center', padding: '1rem' }}>
            <section role="dialog" aria-modal="true" aria-labelledby="phone-login-title" onClick={(event) => event.stopPropagation()} style={{ width: '100%', maxWidth: 380, padding: '1.5rem', borderRadius: 18, background: 'var(--card-bg)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }}>
                <h2 id="phone-login-title" style={{ marginTop: 0 }}>Sign in with phone</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '.9rem' }}>{confirmation ? 'Enter the verification code sent to your phone.' : 'We’ll send you a one-time verification code.'}</p>
                {confirmation ? (
                    <form onSubmit={verifyCode}>
                        <label htmlFor="phone-login-code">Verification code</label>
                        <input id="phone-login-code" autoComplete="one-time-code" inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value)} required style={inputStyle} />
                        <Button type="submit" disabled={busy || !code.trim()} style={{ width: '100%', marginTop: 12 }}>{busy ? 'Verifying…' : 'Verify and sign in'}</Button>
                    </form>
                ) : (
                    <form onSubmit={sendCode}>
                        <label htmlFor="phone-login-number">Mobile number</label>
                        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                            <select aria-label="Country calling code" value={countryCode} onChange={(event) => setCountryCode(event.target.value)} style={{ ...inputStyle, width: '42%', marginTop: 0, padding: '10px 6px' }}>
                                {countryCodes.map(([country, dialCode, name]) => <option key={`${country}-${dialCode}`} value={dialCode}>{country} {dialCode} · {name}</option>)}
                            </select>
                            <input id="phone-login-number" type="tel" autoComplete="tel-national" inputMode="tel" placeholder="Mobile number" value={phone} onChange={(event) => setPhone(event.target.value)} required style={{ ...inputStyle, flex: 1, minWidth: 0, marginTop: 0 }} />
                        </div>
                        <Button type="submit" disabled={busy || !phone.trim()} style={{ width: '100%', marginTop: 12 }}>{busy ? 'Sending code…' : 'Send verification code'}</Button>
                    </form>
                )}
                {error && <p role="alert" style={{ color: 'var(--error)', fontSize: '.85rem' }}>{error}</p>}
                <div id="phone-login-recaptcha" />
                <button type="button" onClick={onClose} style={{ width: '100%', marginTop: 10, padding: 10, color: 'var(--text-secondary)', background: 'transparent', border: 0, cursor: 'pointer' }}>Cancel</button>
            </section>
        </div>
    );
};

const inputStyle = { display: 'block', boxSizing: 'border-box', width: '100%', marginTop: 8, padding: 12, borderRadius: 10, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', color: 'var(--text-primary)', fontSize: '1rem' };
