import React, { useState } from 'react';
import { db } from '../firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { Button } from '../components/Common';
import { useToast } from '../components/Feedback';
import { uploadImage } from '../utils/uploadImage';
import { playersDB } from '../utils/db';
import { generateId } from '../utils/utils';
import { fetchPlayerById, fetchPlayerByUserUid, syncPlayer } from '../utils/syncService';
import { validateUsername, isUsernameAvailable, claimUsernameAndPublishPublicPlayer } from '../utils/playerDirectory';
import { useBackHandler } from '../utils/backNavigation';

export const PlayerProfileSetup = ({ user, initialData, onComplete, onSkip }) => {
    const [step, setStep] = useState(1);
    useBackHandler(step > 1, () => {
        setStep(1);
        return true;
    });
    const [loading, setLoading] = useState(false);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [formError, setFormError] = useState('');
    const { showToast } = useToast();
    const [usernameStatus, setUsernameStatus] = useState({ checking: false, message: '', error: '' });
    const [formData, setFormData] = useState({
        fullName: initialData?.fullName || user?.displayName || '',
        username: initialData?.username || '',
        mobileNumber: initialData?.mobileNumber || '',
        dob: initialData?.dob || '',
        city: initialData?.city || '',
        about: initialData?.about || '',
        profilePhotoUrl: initialData?.profilePhotoUrl || user?.photoURL || '',
        playerType: initialData?.playerType || '',
        battingStyle: initialData?.battingStyle || '',
        bowlingStyle: initialData?.bowlingStyle || '',
        jerseyNumber: initialData?.jerseyNumber || ''
    });

    const playerTypesList = [
        { id: 'batsman', label: 'Batsman', icon: '🏏' },
        { id: 'bowler', label: 'Bowler', icon: '🥎' },
        { id: 'all-rounder', label: 'All-rounder', icon: '⚡' }
    ];

    const selectPlayerType = (typeId) => {
        setFormData(prev => ({
            ...prev,
            playerType: typeId
        }));
    };

    const handleCheckUsername = async (rawValue) => {
        const validation = validateUsername(rawValue);
        if (!validation.valid) {
            setUsernameStatus({ checking: false, message: '', error: validation.error });
            return false;
        }
        setUsernameStatus({ checking: true, message: '', error: '' });
        try {
            const res = await isUsernameAvailable(validation.username, initialData?.linkedPlayerId || null);
            if (res.available) {
                setUsernameStatus({ checking: false, message: `@${validation.usernameLower} is available`, error: '' });
                return true;
            }
            setUsernameStatus({ checking: false, message: '', error: res.error || 'This username is already taken.' });
            return false;
        } catch (err) {
            console.warn('Username availability check failed:', err);
            setUsernameStatus({ checking: false, message: '', error: '' });
            return true;
        }
    };

    const handleSave = async () => {
        setFormError('');
        if (uploadingImage) {
            setFormError("Please wait for the profile photo upload to finish.");
            return;
        }
        if (!formData.fullName || !formData.playerType) {
            setFormError("Name and Player Type are required!");
            return;
        }

        const usernameCheck = validateUsername(formData.username);
        if (!usernameCheck.valid) {
            setFormError(usernameCheck.error);
            setStep(1);
            return;
        }

        const normalizedMobile = formData.mobileNumber.replace(/\D/g, '').slice(-10);
        if (formData.mobileNumber && normalizedMobile.length !== 10) {
            setFormError("Please enter a valid 10-digit mobile number.");
            return;
        }

        setLoading(true);
        try {
            const trimmedName = formData.fullName.trim();
            let existingPlayer = null;

            // 1. Reuse existing linkedPlayerId if valid and owned by this user (or unclaimed)
            if (initialData?.linkedPlayerId) {
                const byId = await playersDB.getById(initialData.linkedPlayerId)
                    || await fetchPlayerById(initialData.linkedPlayerId).catch(() => null);
                if (byId && (!byId.userUid || byId.userUid === user.uid)) {
                    existingPlayer = byId;
                }
            }

            // 2. Otherwise check if this user already has a player record by userUid
            if (!existingPlayer) {
                existingPlayer = await playersDB.getByUserUid(user.uid)
                    || await fetchPlayerByUserUid(user.uid).catch(() => null);
            }

            // 3. Fallback: check phoneNumber if provided (only claim if unclaimed or same user)
            if (!existingPlayer && normalizedMobile) {
                const byPhone = await playersDB.getByPhoneNumber(normalizedMobile);
                if (byPhone) {
                    if (byPhone.userUid && byPhone.userUid !== user.uid) {
                        setFormError("This mobile number is already linked to another player account.");
                        setLoading(false);
                        return;
                    }
                    existingPlayer = byPhone;
                }
            }

            const targetPlayerId = existingPlayer?.id || generateId();
            const previousUsername = initialData?.username || existingPlayer?.username || null;

            const basePlayer = existingPlayer
                ? {
                    ...existingPlayer,
                    name: trimmedName,
                    city: formData.city.trim() || null,
                    profilePhotoUrl: formData.profilePhotoUrl || null,
                    userUid: user.uid,
                    ownerUid: existingPlayer.ownerUid || user.uid,
                    ...(normalizedMobile ? { phoneNumber: normalizedMobile } : {})
                }
                : {
                    id: targetPlayerId,
                    name: trimmedName,
                    city: formData.city.trim() || null,
                    profilePhotoUrl: formData.profilePhotoUrl || null,
                    ...(normalizedMobile ? { phoneNumber: normalizedMobile } : {}),
                    isVerified: false,
                    userUid: user.uid,
                    ownerUid: user.uid,
                    createdAt: Date.now(),
                    stats: {
                        batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
                        bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
                    },
                    badges: []
                };

            // Ensure players/{playerId} exists in Firestore with userUid before publishing publicPlayers/{playerId}
            await playersDB.save({ ...basePlayer, isDirty: 0 }, true);
            const synced = await syncPlayer(basePlayer);
            if (!synced) {
                showToast("Could not sync your player profile to the cloud. Please verify your account and try again.", 'error');
                setLoading(false);
                return;
            }

            const { username, usernameLower } = await claimUsernameAndPublishPublicPlayer({
                user,
                playerId: targetPlayerId,
                displayName: trimmedName,
                username: usernameCheck.username,
                profilePhotoUrl: formData.profilePhotoUrl || null,
                previousUsername
            });

            const playerToSave = {
                ...basePlayer,
                username,
                usernameLower,
                isDirty: 0
            };

            await playersDB.save(playerToSave, true);
            await syncPlayer(playerToSave);

            const userRef = doc(db, 'users', user.uid);
            const profileData = {
                uid: user.uid,
                linkedPlayerId: playerToSave.id,
                fullName: trimmedName,
                username,
                usernameLower,
                mobileNumber: normalizedMobile || null,
                dob: formData.dob || null,
                city: formData.city || null,
                about: formData.about.trim() || null,
                profilePhotoUrl: formData.profilePhotoUrl || null,
                playerType: formData.playerType,
                battingStyle: formData.battingStyle || null,
                bowlingStyle: formData.bowlingStyle || null,
                jerseyNumber: formData.jerseyNumber ? parseInt(formData.jerseyNumber, 10) : null,
                profileCompleted: true,
                profileSetupDismissed: false,
                createdAt: initialData?.createdAt || serverTimestamp(),
                updatedAt: serverTimestamp()
            };

            await setDoc(userRef, profileData, { merge: true });
            onComplete(profileData);
        } catch (error) {
            console.error("Error saving profile:", error);
            if (error?.message === 'USERNAME_TAKEN') {
                setUsernameStatus({ checking: false, message: '', error: 'This username is already taken.' });
                setFormError("That username is already taken. Please choose another.");
                setStep(1);
            } else {
                showToast("Failed to save profile. Please try again.", 'error');
            }
        } finally {
            setLoading(false);
        }
    };

    const handleSkip = async () => {
        setLoading(true);
        try {
            const userRef = doc(db, 'users', user.uid);
            const minimalData = {
                uid: user.uid,
                profileCompleted: false,
                profileSetupDismissed: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };
            await setDoc(userRef, minimalData, { merge: true });
            onSkip();
        } catch (error) {
            console.error("Error skipping profile:", error);
            onSkip();
        } finally {
            setLoading(false);
        }
    };

    const handleImageChange = async (e) => {
        const input = e.target;
        const file = input.files?.[0];
        if (!file) return;

        const isImageFile = file.type.startsWith('image/')
            || /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(file.name || '');
        if (!isImageFile) {
            setFormError('Please select a valid image file.');
            input.value = '';
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setFormError('Image must be under 5MB.');
            input.value = '';
            return;
        }

        setUploadingImage(true);
        setFormError('');
        try {
            const url = await uploadImage(file, 'profiles');
            setFormData(prev => ({ ...prev, profilePhotoUrl: url }));
        } catch (error) {
            console.error('Failed to upload profile photo:', error);
            setFormError('Failed to upload image. Please try again.');
            showToast('Failed to upload image. Please try again.', 'error');
        } finally {
            setUploadingImage(false);
            input.value = '';
        }
    };

    return (
        <div className="profile-setup-overlay">
            <div className="profile-setup-card">
                <div className="setup-header">
                    <h2>Setup Your Profile</h2>
                    <p>Tell us a bit about your cricket life</p>
                    <div className="step-indicator">
                        <div className={`step-dot ${step === 1 ? 'active' : ''}`} />
                        <div className={`step-dot ${step === 2 ? 'active' : ''}`} />
                    </div>
                </div>

                <div className="setup-content">
                    {step === 1 ? (
                        <div className="setup-section fade-in">
                            <h3 className="section-title">Step 1: Basic Details</h3>
                            <div className="input-group">
                                <label>Full Name *</label>
                                <input
                                    type="text"
                                    placeholder="Enter your full name"
                                    value={formData.fullName}
                                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                                />
                            </div>
                            <div className="input-group">
                                <label>Username *</label>
                                <input
                                    type="text"
                                    placeholder="e.g. virat_18 (3-20 chars)"
                                    value={formData.username}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setFormData({ ...formData, username: val });
                                        setUsernameStatus({ checking: false, message: '', error: '' });
                                    }}
                                    onBlur={() => formData.username && handleCheckUsername(formData.username)}
                                />
                                <p style={{ fontSize: '0.72rem', marginTop: '4px', color: usernameStatus.error ? 'var(--error, #EF4444)' : usernameStatus.message ? 'var(--selected-text, #15803D)' : 'var(--text-secondary, #64748B)' }}>
                                    {usernameStatus.checking
                                        ? 'Checking availability...'
                                        : usernameStatus.error || usernameStatus.message || 'Letters, numbers, and underscores only (3–20 characters).'}
                                </p>
                            </div>
                            <div className="input-group">
                                <label>Date of Birth</label>
                                <input
                                    type="date"
                                    value={formData.dob}
                                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                                />
                            </div>
                            <div className="input-group">
                                <label>Mobile Number</label>
                                <input
                                    type="tel"
                                    placeholder="10-digit mobile number"
                                    value={formData.mobileNumber}
                                    onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                                />
                            </div>
                            <div className="input-group">
                                <label>City</label>
                                <input
                                    type="text"
                                    placeholder="Which city do you play in?"
                                    value={formData.city}
                                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                                />
                            </div>
                            <div className="input-group">
                                <label>Profile Photo</label>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                                    <div style={{
                                        width: '64px',
                                        height: '64px',
                                        borderRadius: '50%',
                                        background: 'var(--surface-subtle, #F1F5F9)',
                                        border: '2px solid var(--card-gray, #E5E7EB)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        overflow: 'hidden',
                                        flexShrink: 0
                                    }}>
                                        {formData.profilePhotoUrl ? (
                                            <img
                                                src={formData.profilePhotoUrl}
                                                alt="Profile preview"
                                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                            />
                                        ) : (
                                            <span style={{ fontSize: '1.5rem' }}>📷</span>
                                        )}
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleImageChange}
                                            disabled={uploadingImage}
                                            style={{ padding: '8px', fontSize: '0.85rem' }}
                                        />
                                        {uploadingImage && <p style={{ fontSize: '0.75rem', color: 'var(--primary)', marginTop: '4px' }}>Uploading...</p>}
                                    </div>
                                </div>
                            </div>
                            <div className="input-group">
                                <label>About</label>
                                <textarea
                                    placeholder="Write a short bio about yourself"
                                    value={formData.about}
                                    onChange={(e) => setFormData({ ...formData, about: e.target.value })}
                                    rows="4"
                                />
                            </div>
                            {formError && <p role="alert" style={{ color: 'var(--error)', fontSize: '0.85rem', marginBottom: '0.75rem' }}>{formError}</p>}
                            <div className="setup-actions">
                                <Button className="btn-block" disabled={uploadingImage || loading} onClick={async () => {
                                    setFormError('');
                                    if (!formData.fullName.trim()) {
                                        setFormError("Name is required");
                                        return;
                                    }
                                    const usernameCheck = validateUsername(formData.username);
                                    if (!usernameCheck.valid) {
                                        setUsernameStatus({ checking: false, message: '', error: usernameCheck.error });
                                        setFormError(usernameCheck.error);
                                        return;
                                    }
                                    const available = await handleCheckUsername(usernameCheck.username);
                                    if (!available) return;
                                    setStep(2);
                                }}>Next Step</Button>
                                <button className="skip-btn" onClick={handleSkip} disabled={loading}>Skip for now</button>
                            </div>
                        </div>
                    ) : (
                        <div className="setup-section fade-in">
                            <h3 className="section-title">Step 2: Cricket Role</h3>
                            <div className="roles-grid">
                                {playerTypesList.map(type => (
                                    <div
                                        key={type.id}
                                        className={`role-card ${formData.playerType === type.id ? 'selected' : ''}`}
                                        onClick={() => selectPlayerType(type.id)}
                                    >
                                        <span className="role-icon">{type.icon}</span>
                                        <span className="role-label">{type.label}</span>
                                    </div>
                                ))}
                            </div>

                            <div className="role-details fade-in">
                                <div className="input-row">
                                    <div className="input-group">
                                        <label>Batting Style</label>
                                        <select
                                            value={formData.battingStyle}
                                            onChange={(e) => setFormData({ ...formData, battingStyle: e.target.value })}
                                        >
                                            <option value="">Select</option>
                                            <option value="Right-hand">Right-hand</option>
                                            <option value="Left-hand">Left-hand</option>
                                        </select>
                                    </div>
                                    <div className="input-group">
                                        <label>Bowling Style</label>
                                        <select
                                            value={formData.bowlingStyle}
                                            onChange={(e) => setFormData({ ...formData, bowlingStyle: e.target.value })}
                                        >
                                            <option value="">Select</option>
                                            <option value="Right-arm Fast">Right-arm Fast</option>
                                            <option value="Right-arm Medium">Right-arm Medium</option>
                                            <option value="Right-arm Spin">Right-arm Spin</option>
                                            <option value="Left-arm Fast">Left-arm Fast</option>
                                            <option value="Left-arm Medium">Left-arm Medium</option>
                                            <option value="Left-arm Spin">Left-arm Spin</option>
                                        </select>
                                    </div>
                                </div>
                                <div className="input-group">
                                    <label>Jersey Number</label>
                                    <input
                                        type="number"
                                        placeholder="e.g. 7"
                                        value={formData.jerseyNumber}
                                        onChange={(e) => setFormData({ ...formData, jerseyNumber: e.target.value })}
                                    />
                                </div>
                            </div>

                            {formError && <p role="alert" style={{ color: 'var(--error)', fontSize: '0.85rem', marginBottom: '0.75rem' }}>{formError}</p>}
                            <div className="setup-actions">
                                <Button className="btn-block" onClick={handleSave} disabled={loading}>
                                    {loading ? 'Saving...' : 'Finish & Continue'}
                                </Button>
                                <button className="back-btn" onClick={() => setStep(1)}>Back</button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <style>{`
                .profile-setup-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(15, 23, 42, 0.45);
                    backdrop-filter: blur(8px);
                    z-index: 2000;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 1.5rem;
                }
                .profile-setup-card {
                    background: var(--card-bg, #FFFFFF);
                    color: var(--text-primary, #111827);
                    width: 100%;
                    max-width: 450px;
                    border-radius: 24px;
                    border: 1px solid var(--card-gray, #E5E7EB);
                    padding: 2rem;
                    box-shadow: 0 20px 45px rgba(17, 24, 39, 0.16);
                    max-height: 90vh;
                    overflow-y: auto;
                }
                .setup-header {
                    text-align: center;
                    margin-bottom: 2rem;
                }
                .setup-header h2 {
                    font-size: 1.75rem;
                    font-weight: 800;
                    color: var(--text-primary, #111827);
                    margin-bottom: 0.5rem;
                }
                .setup-header p {
                    color: var(--text-secondary, #64748B);
                    font-size: 0.9rem;
                }
                .step-indicator {
                    display: flex;
                    justify-content: center;
                    gap: 8px;
                    margin-top: 1rem;
                }
                .step-dot {
                    width: 24px;
                    height: 4px;
                    background: var(--card-gray, #E5E7EB);
                    border-radius: 2px;
                    transition: all 0.3s;
                }
                .step-dot.active {
                    background: var(--primary, #16803D);
                    width: 32px;
                }
                .section-title {
                    font-size: 1.1rem;
                    margin-bottom: 1.5rem;
                    font-weight: 700;
                    color: var(--primary, #16803D);
                }
                .input-group {
                    margin-bottom: 1.25rem;
                }
                .input-group label {
                    display: block;
                    font-size: 0.8rem;
                    margin-bottom: 0.5rem;
                    color: var(--text-secondary, #64748B);
                    font-weight: 600;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                }
                .input-group input, .input-group select, .input-group textarea {
                    width: 100%;
                    background: var(--light, #F8FAFC);
                    border: 1px solid var(--card-gray, #E5E7EB);
                    border-radius: 12px;
                    padding: 12px 16px;
                    color: var(--text-primary, #111827);
                    font-size: 0.95rem;
                    transition: border-color 0.2s, background-color 0.2s, box-shadow 0.2s;
                    font-family: inherit;
                    color-scheme: light;
                }
                .input-group input::placeholder, .input-group textarea::placeholder {
                    color: var(--text-secondary, #64748B);
                }
                .input-group textarea {
                    resize: vertical;
                    min-height: 96px;
                }
                .input-group input:focus, .input-group textarea:focus, .input-group select:focus {
                    border-color: var(--primary, #16803D);
                    background: var(--card-bg, #FFFFFF);
                    box-shadow: 0 0 0 3px rgba(22, 128, 61, 0.14);
                    outline: none;
                }
                .roles-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 1rem;
                    margin-bottom: 1.5rem;
                }
                .role-card {
                    background: var(--light, #F8FAFC);
                    border: 1px solid var(--card-gray, #E5E7EB);
                    color: var(--text-primary, #111827);
                    border-radius: 16px;
                    padding: 1.25rem;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 0.75rem;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .role-card:hover {
                    background: var(--selected-bg, #EAFCE8);
                }
                .role-card.selected {
                    background: var(--selected-bg, #EAFCE8);
                    border-color: var(--selected-text, #15803D);
                    color: var(--selected-text, #15803D);
                    box-shadow: 0 4px 12px rgba(21, 128, 61, 0.15);
                }
                .role-icon { font-size: 1.5rem; }
                .role-label { font-size: 0.85rem; font-weight: 600; }
                .role-details {
                    background: var(--light, #F8FAFC);
                    padding: 1.25rem;
                    border-radius: 16px;
                    margin-bottom: 1.5rem;
                    border: 1px solid var(--card-gray, #E5E7EB);
                }
                .input-row {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 1rem;
                }
                .setup-actions {
                    margin-top: 2rem;
                    display: flex;
                    flex-direction: column;
                    gap: 0.75rem;
                }
                .skip-btn, .back-btn {
                    background: transparent;
                    border: none;
                    color: var(--text-secondary, #64748B);
                    font-size: 0.85rem;
                    padding: 8px;
                    cursor: pointer;
                    text-decoration: underline;
                }
                .skip-btn:hover, .back-btn:hover { color: var(--text-primary, #111827); }
                .fade-in {
                    animation: fadeIn 0.4s ease-out;
                }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>
        </div>
    );
};
