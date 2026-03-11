import React, { useState, useEffect } from 'react';
import { teamsDB } from '../utils/db';
import { Button, Card, Input, EmptyState, TeamAvatar } from '../components/Common';
import { generateId } from '../utils/utils';
import { usePlayerMap } from '../hooks/usePlayers';
import { fetchPlayerById } from '../utils/syncService';


export const TeamList = ({ onSelectTeam, onAddTeam, onEditTeam, onSelectPlayer }) => {
    const [teams, setTeams] = useState([]);
    const { resolvePlayer, loading: playersLoading, refreshPlayerMap } = usePlayerMap();

    useEffect(() => {
        loadTeams();
    }, []);

    const loadTeams = async () => {
        try {
            if (refreshPlayerMap) await refreshPlayerMap();
            const allTeams = await teamsDB.getAll();
            setTeams(allTeams || []);
        } catch (error) {
            console.error("Failed to load teams:", error);
        }
    };

    return (
        <div className="team-list">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <h2 style={{
                    margin: 0,
                    fontSize: '2.2rem',
                    fontFamily: 'var(--neo-font-ui)',
                    fontWeight: 800,
                    background: 'linear-gradient(135deg, #fff 0%, var(--primary) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    letterSpacing: '-1px'
                }}>
                    My Teams
                </h2>
                <Button onClick={onAddTeam} style={{ borderRadius: '20px', padding: '10px 20px', background: 'var(--primary)' }}>+ New Team</Button>
            </div>

            {teams.length === 0 ? (
                <EmptyState
                    icon="👥"
                    title="No teams created yet"
                    description="Create teams to start scoring matches."
                >
                    <Button onClick={onAddTeam}>+ Create My First Team</Button>
                </EmptyState>
            ) : (
                <div style={{ display: 'grid', gap: '1.5rem' }}>
                    {teams.map(team => (
                        <div key={team.id} className="glass-card"
                            style={{
                                transition: 'all 0.3s ease',
                                borderLeft: `5px solid ${team.color || 'var(--primary)'}`
                            }}
                            onMouseOver={(e) => { e.currentTarget.style.transform = 'translateY(-4px)'; e.currentTarget.style.boxShadow = '0 12px 30px rgba(0,0,0,0.3)'; }}
                            onMouseOut={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = 'none'; }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.8rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                    <TeamAvatar name={team.name} logoUrl={team.logoUrl} color={team.color} />
                                    <h3 style={{ margin: 0 }}>{team.name}</h3>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{team.players.length} Players</div>
                                    <Button
                                        variant="secondary"
                                        size="small"
                                        onClick={() => onEditTeam && onEditTeam(team)}
                                        style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                                    >
                                        Edit
                                    </Button>
                                </div>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                {team.players.map(pRef => {
                                    const pId = typeof pRef === 'string' ? pRef : pRef.id;
                                    const p = resolvePlayer(pId);
                                    return (
                                        <div
                                            key={pId}
                                            onClick={() => onSelectPlayer && onSelectPlayer(pId)}
                                            className="team-chip"
                                        >
                                            👤 {p.name}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )
            }
        </div >
    );
};

// players: array of { id, name, phone, verified, method, tempName, tempPhone, resolvedPlayer }
export const TeamForm = ({ onSave, onCancel, teamToEdit = null }) => {
    const [name, setName] = useState(teamToEdit?.name || '');
    const [logoUrl, setLogoUrl] = useState(teamToEdit?.logoUrl || '');
    const [isProcessingImage, setIsProcessingImage] = useState(false);
    const [players, setPlayers] = useState([{ method: 'phone', tempPhone: '', tempName: '' }]);
    const fileInputRef = React.useRef(null);
    const [isSaving, setIsSaving] = useState(false);
    const [dbReady, setDbReady] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        const checkDB = async () => {
            try {
                const { initDB, playersDB } = await import('../utils/db');
                await initDB();

                if (teamToEdit) {
                    const mappedPlayers = [];
                    for (const pRef of teamToEdit.players) {
                        const pId = typeof pRef === 'string' ? pRef : pRef.id;
                        const pData = await playersDB.getById(pId);
                        mappedPlayers.push({
                            id: pId,
                            method: pData?.phoneNumber ? 'phone' : 'manual',
                            tempPhone: pData?.phoneNumber || '',
                            tempName: pData?.name || '',
                            resolvedPlayer: pData,
                            isExisting: true
                        });
                    }
                    setPlayers(mappedPlayers.length > 0 ? mappedPlayers : [{ method: 'phone', tempPhone: '', tempName: '' }]);
                }

                setDbReady(true);
                setError(null);
            } catch (e) {
                console.error("DB Readiness Check Failed:", e);
                setDbReady(false);
                setError("Database not ready. Please refresh the page.");
            }
        };
        checkDB();
    }, [teamToEdit]);

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (file.size > 2 * 1024 * 1024) {
            alert("File is too large. Please select an image under 2MB.");
            return;
        }

        setIsProcessingImage(true);
        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 120;
                const MAX_HEIGHT = 120;
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        width *= MAX_HEIGHT / height;
                        height = MAX_HEIGHT;
                    }
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
                setLogoUrl(dataUrl);
                setIsProcessingImage(false);
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    };

    const handleAddPlayer = () => setPlayers(prev => [...prev, { method: 'phone', tempPhone: '', tempName: '' }]);

    const updatePlayer = (index, updates) => {
        setPlayers(prev => {
            const newPlayers = [...prev];
            if (newPlayers[index]) {
                newPlayers[index] = { ...newPlayers[index], ...updates };
            }
            return newPlayers;
        });
        setError(null);
    };

    const handlePhoneLookup = async (index, phone) => {
        // 1. Immediate sync update for smooth typing
        updatePlayer(index, { tempPhone: phone });

        const normalized = phone.replace(/\D/g, '').slice(-10);

        // 2. Async lookup
        if (normalized.length === 10) {
            try {
                const { playersDB } = await import('../utils/db');
                const existing = await playersDB.getByPhoneNumber(normalized);
                if (existing) {
                    updatePlayer(index, { resolvedPlayer: existing, tempName: existing.name });
                } else {
                    updatePlayer(index, { resolvedPlayer: null });
                }
            } catch (err) {
                console.warn("Lookup failed:", err);
            }
        } else {
            updatePlayer(index, { resolvedPlayer: null });
        }
    };

    const handleLinkLookup = async (index, linkId) => {
        // Immediate update
        updatePlayer(index, { tempPhone: linkId }); // Using tempPhone as storage for the ID/link string

        const id = linkId.trim();
        if (id.length > 10) { // UUIDs/IDs are usually long
            try {
                // First check local DB
                const { playersDB } = await import('../utils/db');
                let existing = await playersDB.getById(id);

                if (!existing) {
                    // Try Firestore
                    console.log(`[TeamForm] Looking up player by ID in cloud: ${id}`);
                    existing = await fetchPlayerById(id);
                    if (existing) {
                        // Save locally for future use
                        await playersDB.save(existing, true);
                    }
                }

                if (existing) {
                    updatePlayer(index, { resolvedPlayer: existing, tempName: existing.name });
                } else {
                    updatePlayer(index, { resolvedPlayer: null });
                }
            } catch (err) {
                console.warn("Link lookup failed:", err);
            }
        } else {
            updatePlayer(index, { resolvedPlayer: null });
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);

        if (!dbReady) {
            setError("Database is still initializing...");
            return;
        }

        const trimmedName = name.trim();
        if (!trimmedName) {
            setError("Team name is required.");
            return;
        }

        // Validate players
        const validPlayersInput = players.filter(p => {
            if (p.method === 'phone') {
                const normalized = p.tempPhone.replace(/\D/g, '').slice(-10);
                return normalized.length === 10 && p.tempName.trim();
            }
            if (p.method === 'link') {
                return p.tempPhone.trim() && p.resolvedPlayer;
            }
            return p.tempName.trim();
        });

        if (validPlayersInput.length < 2) {
            setError("At least 2 valid players are required.");
            return;
        }

        setIsSaving(true);
        try {
            const { playersDB, teamsDB } = await import('../utils/db');
            const playerIds = [];

            for (const pInput of validPlayersInput) {
                if (pInput.method === 'phone') {
                    const normalized = pInput.tempPhone.replace(/\D/g, '').slice(-10);
                    const existing = await playersDB.getByPhoneNumber(normalized);

                    if (existing) {
                        playerIds.push(existing.id);
                    } else {
                        const newId = generateId();
                        const newPlayer = {
                            id: newId,
                            name: pInput.tempName.trim(),
                            phoneNumber: normalized,
                            isVerified: false,
                            ownerUid: null,
                            createdAt: Date.now(),
                            stats: {
                                batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
                                bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
                            },
                            badges: []
                        };
                        await playersDB.save(newPlayer);
                        playerIds.push(newId);
                    }
                } else if (pInput.method === 'link') {
                    if (pInput.resolvedPlayer) {
                        playerIds.push(pInput.resolvedPlayer.id);
                    }
                } else {
                    // Manual entry - always new ID for now as per "Never silently reuse IDs"
                    const newId = generateId();
                    const newPlayer = {
                        id: newId,
                        name: pInput.tempName.trim(),
                        // Omit phoneNumber to allow multiple nulls in unique index
                        isVerified: false,
                        ownerUid: null,
                        createdAt: Date.now(),
                        stats: {
                            batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
                            bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
                        },
                        badges: []
                    };
                    await playersDB.save(newPlayer);
                    playerIds.push(newId);
                }
            }

            const team = {
                ...(teamToEdit || {}),
                id: teamToEdit?.id || generateId(),
                name: trimmedName,
                logoUrl: logoUrl.trim(),
                color: teamToEdit?.color || 'var(--primary)',
                ownerUid: teamToEdit?.ownerUid || null,
                players: playerIds.map(id => ({ id, role: 'player' })), // Standard structure: {id, role}
                updatedAt: Date.now()
            };

            if (!teamToEdit) {
                team.createdAt = Date.now();
                console.log("[TeamForm] Adding team:", team);
                await teamsDB.add(team);
            } else {
                console.log("[TeamForm] Updating team:", team);
                await teamsDB.update(team);
            }

            setSuccess(true);
            setTimeout(() => onSave(), 1000);

        } catch (err) {
            console.error("Save error:", err);
            setError("Failed to save team. Please check your data.");
            setIsSaving(false);
        }
    };

    return (
        <div className="team-form" style={{ paddingBottom: '2rem', animation: 'fadeIn 0.4s ease-out' }}>
            <h2 style={{ marginBottom: '1.5rem', letterSpacing: '-0.5px' }}>{teamToEdit ? 'Edit Team' : 'Create New Team'}</h2>

            {error && <div className="error-banner" style={{ background: 'rgba(244, 67, 54, 0.1)', color: 'var(--error)', padding: '12px', borderRadius: '8px', marginBottom: '1rem', border: '1px solid var(--error)' }}>{error}</div>}
            {success && <div className="success-banner" style={{ background: 'rgba(16, 185, 129, 0.1)', color: 'var(--success)', padding: '12px', borderRadius: '8px', marginBottom: '1rem', border: '1px solid var(--success)', textAlign: 'center' }}>Team saved successfully!</div>}

            <form onSubmit={handleSubmit}>
                <Input label="Team Name" value={name} onChange={(e) => { setName(e.target.value); setError(null); }} placeholder="e.g. Street Warriors" required disabled={isSaving || success} />

                <div style={{ marginBottom: '2rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.8rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Team Logo</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                        <TeamAvatar name={name || 'Team'} logoUrl={logoUrl} size="64px" fontSize="1.5rem" />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <Button type="button" variant="secondary" onClick={() => fileInputRef.current.click()} disabled={isSaving || isProcessingImage} style={{ fontSize: '0.85rem', padding: '8px 16px' }}>
                                {isProcessingImage ? 'Processing...' : logoUrl ? 'Change Photo' : 'Upload Logo'}
                            </Button>
                        </div>
                        <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" style={{ display: 'none' }} />
                    </div>
                </div>

                <div style={{ marginTop: '2rem' }}>
                    <h3 style={{ marginBottom: '0.5rem' }}>Players</h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.5rem', fontWeight: 500 }}>Add at least 2 players to the team.</p>

                    {players.map((p, index) => (
                        <div key={index} className="glass-card" style={{ marginBottom: '1.5rem', padding: '20px' }}>
                            <div style={{ display: 'flex', gap: '8px', marginBottom: '1rem' }}>
                                <button
                                    type="button"
                                    onClick={() => updatePlayer(index, { method: 'phone' })}
                                    style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid var(--glass-border)', background: p.method === 'phone' ? 'var(--primary)' : 'var(--surface-light)', color: p.method === 'phone' ? 'white' : 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.8rem' }}
                                >
                                    Add by Phone
                                </button>
                                <button
                                    type="button"
                                    onClick={() => updatePlayer(index, { method: 'manual' })}
                                    style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid var(--glass-border)', background: p.method === 'manual' ? 'var(--primary)' : 'var(--surface-light)', color: p.method === 'manual' ? 'white' : 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.8rem' }}
                                >
                                    Add Manually
                                </button>
                                <button
                                    type="button"
                                    onClick={() => updatePlayer(index, { method: 'link' })}
                                    style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid var(--glass-border)', background: p.method === 'link' ? 'var(--primary)' : 'var(--surface-light)', color: p.method === 'link' ? 'white' : 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.8rem' }}
                                >
                                    By Link
                                </button>
                            </div>

                            {p.method === 'phone' ? (
                                <div>
                                    <Input
                                        type="tel"
                                        placeholder="Enter Phone Number (10 digits)"
                                        value={p.tempPhone}
                                        onChange={(e) => handlePhoneLookup(index, e.target.value)}
                                        disabled={isSaving || success}
                                    />
                                    {p.resolvedPlayer ? (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px', background: 'rgba(34, 197, 94, 0.1)', borderRadius: '8px', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
                                            <span style={{ fontSize: '1.2rem' }}>👤</span>
                                            <div>
                                                <div style={{ fontWeight: 'bold' }}>{p.resolvedPlayer.name}</div>
                                                <div style={{ fontSize: '0.7rem', color: '#22c55e' }}>{p.resolvedPlayer.isVerified ? '✓ Verified Player' : 'Already in System'}</div>
                                            </div>
                                        </div>
                                    ) : (
                                        p.tempPhone.replace(/\D/g, '').length === 10 && (
                                            <Input
                                                placeholder="Enter Player Name"
                                                value={p.tempName}
                                                onChange={(e) => updatePlayer(index, { tempName: e.target.value })}
                                                disabled={isSaving || success}
                                            />
                                        )
                                    )}
                                </div>
                            ) : p.method === 'link' ? (
                                <div style={{ textAlign: 'center', padding: '1rem', background: 'var(--surface-light)', borderRadius: '12px', border: '1px dashed var(--glass-border)' }}>
                                    <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🔗</div>
                                    <h4 style={{ margin: '0 0 0.5rem 0' }}>Invite Player by Link</h4>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                                        Share a secure link for a player to join this team directly.
                                    </p>

                                    {!teamToEdit ? (
                                        <p style={{ fontSize: '0.75rem', color: 'var(--accent)', fontWeight: 'bold' }}>
                                            💡 Save the team first to enable invite links.
                                        </p>
                                    ) : (
                                        <Button
                                            type="button"
                                            variant="primary"
                                            style={{ width: '100%' }}
                                            onClick={async () => {
                                                try {
                                                    const { generateInviteToken } = await import('../utils/syncService');
                                                    let token = teamToEdit.inviteToken;
                                                    if (!token) {
                                                        token = await generateInviteToken(teamToEdit.id);
                                                    }

                                                    const joinUrl = `${window.location.origin}${window.location.pathname}?join=${teamToEdit.id}&token=${token}`;

                                                    if (navigator.share) {
                                                        await navigator.share({
                                                            title: `Join ${teamToEdit.name}`,
                                                            text: `Join our team "${teamToEdit.name}" on Street Scorer!`,
                                                            url: joinUrl
                                                        });
                                                    } else {
                                                        await navigator.clipboard.writeText(joinUrl);
                                                        alert("Invite link copied to clipboard!");
                                                    }
                                                } catch (err) {
                                                    console.error("Share failed:", err);
                                                }
                                            }}
                                        >
                                            Share Invite Link
                                        </Button>
                                    )}
                                </div>
                            ) : (
                                <div>
                                    <Input
                                        placeholder="Enter Player Name"
                                        value={p.tempName}
                                        onChange={(e) => updatePlayer(index, { tempName: e.target.value })}
                                        disabled={isSaving || success}
                                    />
                                    <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '-0.5rem' }}>
                                        💡 This player can be linked to a phone number later to sync stats.
                                    </p>
                                </div>
                            )}

                            {players.length > 2 && (
                                <button
                                    type="button"
                                    onClick={() => setPlayers(players.filter((_, i) => i !== index))}
                                    style={{ background: 'none', border: 'none', color: 'var(--error)', fontSize: '0.75rem', marginTop: '10px', cursor: 'pointer' }}
                                >
                                    Remove Player
                                </button>
                            )}
                        </div>
                    ))}

                    {!isSaving && !success && (
                        <Button type="button" variant="secondary" onClick={() => setPlayers(prev => [...prev, { method: 'phone', tempPhone: '', tempName: '', isNew: true }])} style={{ width: '100%', marginBottom: '2rem' }}>
                            + Add Another Player
                        </Button>
                    )}
                </div>

                <div style={{ display: 'flex', gap: '1rem' }}>
                    <Button type="button" variant="secondary" onClick={onCancel} style={{ flex: 1 }} disabled={isSaving || success}>Cancel</Button>
                    <Button type="submit" style={{ flex: 1 }} disabled={isSaving || success || !dbReady}>
                        {isSaving ? 'Saving...' : 'Save Team'}
                    </Button>
                </div>
            </form>
        </div>
    );
};
