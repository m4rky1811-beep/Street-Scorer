import React, { useState } from 'react';
import { db } from '../firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { Button } from '../components/Common';
import { uploadImage } from '../utils/uploadImage';
import { playersDB } from '../utils/db';
import { generateId } from '../utils/utils';
import { fetchPlayerById, fetchPlayerByUserUid } from '../utils/syncService';

export const PlayerProfileSetup = ({ user, initialData, onComplete, onSkip }) => {
    const [step, setStep] = useState(1);
    const [loading, setLoading] = useState(false);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [formData, setFormData] = useState({
        fullName: initialData?.fullName || user?.displayName || '',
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

    const handleSave = async () => {
        if (!formData.fullName || !formData.playerType) {
            alert("Name and Player Type are required!");
            return;
        }

        const normalizedMobile = formData.mobileNumber.replace(/\D/g, '').slice(-10);
        if (formData.mobileNumber && normalizedMobile.length !== 10) {
            alert("Please enter a valid 10-digit mobile number.");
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
                        alert("This mobile number is already linked to another player account.");
                        setLoading(false);
                        return;
                    }
                    existingPlayer = byPhone;
                }
            }

            const playerToSave = existingPlayer
                ? {
                    ...existingPlayer,
                    name: trimmedName,
                    userUid: user.uid,
                    ownerUid: existingPlayer.ownerUid || user.uid,
                    ...(normalizedMobile ? { phoneNumber: normalizedMobile } : {})
                }
                : {
                    id: generateId(),
                    name: trimmedName,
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

            await playersDB.save(playerToSave);

            const userRef = doc(db, 'users', user.uid);
            const profileData = {
                uid: user.uid,
                linkedPlayerId: playerToSave.id,
                fullName: trimmedName,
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
            alert("Failed to save profile. Please try again.");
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
        const file = e.target.files[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            alert('Please select a valid image file.');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            alert('Image must be under 5MB.');
            return;
        }

        setUploadingImage(true);
        try {
            const url = await uploadImage(file, 'profiles', { maxSize: 512, quality: 0.82 });
            setFormData(prev => ({ ...prev, profilePhotoUrl: url }));
        } catch (error) {
            console.error('Failed to upload profile image:', error);
            alert('Failed to upload image. Please try again.');
        } finally {
            setUploadingImage(false);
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
                                    className="form-control form-control--dark"
                                    type="text"
                                    placeholder="Enter your full name"
                                    value={formData.fullName}
                                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                                />
                            </div>
                            <div className="input-group">
                                <label>Date of Birth</label>
                                <input
                                    className="form-control form-control--dark"
                                    type="date"
                                    value={formData.dob}
                                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                                />
                            </div>
                            <div className="input-group">
                                <label>Mobile Number</label>
                                <input
                                    className="form-control form-control--dark"
                                    type="tel"
                                    placeholder="10-digit mobile number"
                                    value={formData.mobileNumber}
                                    onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                                />
                            </div>
                            <div className="input-group">
                                <label>City</label>
                                <input
                                    className="form-control form-control--dark"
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
                                        background: formData.profilePhotoUrl ? `url(${formData.profilePhotoUrl}) center/cover` : 'rgba(255,255,255,0.1)',
                                        border: '2px solid rgba(255,255,255,0.2)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        overflow: 'hidden',
                                        flexShrink: 0
                                    }}>
                                        {!formData.profilePhotoUrl && <span style={{ fontSize: '1.5rem' }}>📷</span>}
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
                                    className="form-control form-control--dark"
                                    placeholder="Write a short bio about yourself"
                                    value={formData.about}
                                    onChange={(e) => setFormData({ ...formData, about: e.target.value })}
                                    rows="4"
                                />
                            </div>
                            <div className="setup-actions">
                                <Button className="btn-block" disabled={uploadingImage} onClick={() => {
                                    if (!formData.fullName) alert("Name is required");
                                    else setStep(2);
                                }}>{uploadingImage ? 'Uploading Photo...' : 'Next Step'}</Button>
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
                                            className="form-control form-control--dark"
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
                                            className="form-control form-control--dark"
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
                                        className="form-control form-control--dark"
                                        type="number"
                                        placeholder="e.g. 7"
                                        value={formData.jerseyNumber}
                                        onChange={(e) => setFormData({ ...formData, jerseyNumber: e.target.value })}
                                    />
                                </div>
                            </div>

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
                    background: rgba(10, 10, 12, 0.95);
                    backdrop-filter: blur(10px);
                    z-index: 2000;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 1.5rem;
                }
                .profile-setup-card {
                    background: var(--bg-card);
                    width: 100%;
                    max-width: 450px;
                    border-radius: 24px;
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    padding: 2rem;
                    box-shadow: 0 20px 40px rgba(0,0,0,0.4);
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
                    margin-bottom: 0.5rem;
                }
                .setup-header p {
                    color: var(--text-secondary);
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
                    background: rgba(255,255,255,0.1);
                    border-radius: 2px;
                    transition: all 0.3s;
                }
                .step-dot.active {
                    background: var(--stadium-highlight);
                    width: 32px;
                }
                .section-title {
                    font-size: 1.1rem;
                    margin-bottom: 1.5rem;
                    font-weight: 700;
                    color: var(--stadium-highlight);
                }
                .input-group {
                    margin-bottom: 1.25rem;
                }
                .input-group label {
                    display: block;
                    font-size: 0.8rem;
                    margin-bottom: 0.5rem;
                    color: var(--text-secondary);
                    font-weight: 600;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                }
                .input-group input, .input-group select, .input-group textarea {
                    width: 100%;
                    background: var(--form-control-background, var(--surface-light));
                    border: 1px solid var(--glass-border);
                    border-radius: 12px;
                    padding: 12px 16px;
                    color: var(--form-control-foreground, var(--text-light));
                    caret-color: var(--text-light);
                    color-scheme: dark;
                    font-size: 0.95rem;
                    transition: border-color 0.18s ease, box-shadow 0.18s ease;
                    font-family: inherit;
                }
                .input-group input::placeholder, .input-group textarea::placeholder {
                    color: #cbd5e1;
                    opacity: 1;
                }
                .input-group select option {
                    color: var(--text-primary);
                    background: var(--card-bg);
                }
                .input-group input:disabled, .input-group select:disabled, .input-group textarea:disabled {
                    color: #cbd5e1;
                    background: #334155;
                    cursor: not-allowed;
                    opacity: 1;
                }
                .input-group textarea {
                    resize: vertical;
                    min-height: 96px;
                }
                .input-group input:focus, .input-group textarea:focus, .input-group select:focus {
                    border-color: var(--stadium-highlight);
                    outline: none;
                    box-shadow: 0 0 0 3px rgba(0, 200, 83, 0.18);
                }
                .roles-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 1rem;
                    margin-bottom: 1.5rem;
                }
                .role-card {
                    background: rgba(255,255,255,0.05);
                    border: 1px solid rgba(255,255,255,0.1);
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
                    background: rgba(255,255,255,0.08);
                }
                .role-card.selected {
                    background: rgba(74, 222, 128, 0.1);
                    border-color: var(--stadium-highlight);
                    box-shadow: 0 0 15px rgba(74, 222, 128, 0.2);
                }
                .role-icon { font-size: 1.5rem; }
                .role-label { font-size: 0.85rem; font-weight: 600; }
                .role-details {
                    background: rgba(0,0,0,0.2);
                    padding: 1.25rem;
                    border-radius: 16px;
                    margin-bottom: 1.5rem;
                    border: 1px solid rgba(255,255,255,0.05);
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
                    color: var(--text-secondary);
                    font-size: 0.85rem;
                    padding: 8px;
                    cursor: pointer;
                    text-decoration: underline;
                }
                .skip-btn:hover, .back-btn:hover { color: white; }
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
