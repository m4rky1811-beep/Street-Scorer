import React, { useState, useEffect } from 'react';
import { teamsDB, playersDB, tournamentsDB } from '../utils/db';
import { Button, Card, Input, EmptyState, TeamAvatar, ConfirmDialog } from '../components/Common';
import { useToast } from '../components/Feedback';
import { generateId } from '../utils/utils';
import { usePlayerMap } from '../hooks/usePlayers';

import { uploadImage } from '../utils/uploadImage';
import { auth } from '../firebase';
import { fetchTeamById, dedupeTeamPlayers, getPlayerRefId, assertUniqueRegisteredTournamentPlayers } from '../utils/syncService';
import { lookupRegisteredPlayerByPhone, searchRegisteredPlayerByUsername, searchRegisteredPlayersByPrefix } from '../utils/playerDirectory';

export const TeamList = ({ onAddTeam, onEditTeam, onSelectPlayer, selectedTeamId, playerOnly = false, userProfile }) => {
    const [teams, setTeams] = useState([]);
    const [expandedTeamId, setExpandedTeamId] = useState(selectedTeamId || null);
    const [teamPendingDelete, setTeamPendingDelete] = useState(null);
    const [isDeletingTeam, setIsDeletingTeam] = useState(false);
    const { showToast } = useToast();
    const { resolvePlayer, refreshPlayerMap, ensurePlayersLoaded } = usePlayerMap();

    const loadTeams = async () => {
        try {
            if (refreshPlayerMap) await refreshPlayerMap();
            const allTeams = await teamsDB.getAll();
            let visibleTeams = allTeams || [];
            const uid = auth.currentUser?.uid;

            if (playerOnly) {
                let player = uid ? await playersDB.resolveForUser(auth.currentUser, userProfile) : null;
                if (!player?.id) {
                    const mobile = String(userProfile?.mobileNumber || '').replace(/\D/g, '').slice(-10);
                    player = mobile.length === 10 ? await playersDB.getByPhoneNumber(mobile) : null;
                }
                visibleTeams = visibleTeams.filter(team => {
                    const isOwner = uid && (team.ownerUid === uid || !team.ownerUid);
                    const isRosterMember = player?.id && (team.players || []).some(playerRef => {
                        return getPlayerRefId(playerRef) === player.id;
                    });
                    return isOwner || isRosterMember;
                });
            }
            setTeams(visibleTeams);
            if (ensurePlayersLoaded && visibleTeams.length > 0) {
                ensurePlayersLoaded(visibleTeams.flatMap(t => t.players || [])).catch(() => { });
            }

            // Backfill safe display-name map on owned teams so joined members can resolve manual players
            if (uid && visibleTeams.length > 0) {
                const localPlayers = await playersDB.getAll().catch(() => []);
                const localNameMap = Object.fromEntries((localPlayers || []).filter(p => p?.id && p?.name).map(p => [p.id, p.name]));
                for (const team of visibleTeams) {
                    if (team?.ownerUid !== uid) continue;
                    const existingNames = team.playerNames || {};
                    const nextNames = { ...existingNames };
                    let changed = false;
                    for (const ref of (team.players || [])) {
                        const pId = getPlayerRefId(ref);
                        const localName = pId ? localNameMap[pId] : null;
                        if (pId && localName && !nextNames[pId]) {
                            nextNames[pId] = localName;
                            changed = true;
                        }
                    }
                    if (changed) {
                        teamsDB.update({ ...team, playerNames: nextNames, updatedAt: Date.now() }).catch(() => { });
                    }
                }
            }
        } catch (error) {
            console.error("Failed to load teams:", error);
        }
    };

    const isTeamOwner = (team) => {
        const uid = auth.currentUser?.uid;
        if (uid) {
            return Boolean(team?.ownerUid && team.ownerUid === uid);
        }
        return !team?.ownerUid;
    };

    const handleEditTeam = (team) => {
        if (!isTeamOwner(team)) {
            showToast("Only the team owner can edit this team.", 'error');
            return;
        }
        if (onEditTeam) onEditTeam(team);
    };

    const handleDeleteTeam = (team) => {
        if (!isTeamOwner(team)) {
            showToast("Only the team owner can delete this team.", 'error');
            return;
        }
        setTeamPendingDelete(team);
    };

    const confirmDeleteTeam = async () => {
        if (!teamPendingDelete) return;
        setIsDeletingTeam(true);
        try {
            await teamsDB.delete(teamPendingDelete.id);
            if (expandedTeamId === teamPendingDelete.id) {
                setExpandedTeamId(null);
            }
            setTeamPendingDelete(null);
            await loadTeams();
        } catch (err) {
            console.error("Failed to delete team:", err);
            showToast("Could not delete team: " + err.message, 'error');
        } finally {
            setIsDeletingTeam(false);
        }
    };

    useEffect(() => {
        loadTeams();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [playerOnly, userProfile?.mobileNumber]);

    useEffect(() => {
        if (!selectedTeamId || !teams.length) return;
        setExpandedTeamId(selectedTeamId);
        const frame = requestAnimationFrame(() => {
            document.getElementById(`team-${selectedTeamId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        return () => cancelAnimationFrame(frame);
    }, [selectedTeamId, teams]);

    return (
        <div className="team-list">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <h2 style={{
                    margin: 0,
                    fontSize: '2.2rem',
                    fontFamily: 'var(--neo-font-ui)',
                    fontWeight: 800,
                    background: 'linear-gradient(135deg, var(--dark) 0%, var(--primary) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    letterSpacing: '-1px'
                }}>
                    My Teams
                </h2>
                <Button onClick={onAddTeam} style={{ borderRadius: '20px', padding: '10px 20px' }}>+ New Team</Button>
            </div>

            {teams.length === 0 ? (
                <EmptyState
                    icon="👥"
                    title="No teams created yet"
                    description="Create teams to start scoring matches or view your saved rosters here."
                >
                    <Button onClick={onAddTeam}>+ Create My First Team</Button>
                </EmptyState>
            ) : (
                <div className="team-list-grid">
                    {teams.map(team => {
                        const isExpanded = expandedTeamId === team.id;
                        const roster = team.players || [];
                        const canManageTeam = isTeamOwner(team);
                        return (
                        <div id={`team-${team.id}`} key={team.id} className="glass-card team-list-card">
                            <div
                                className={`team-list-card-header ${isExpanded ? 'is-expanded' : ''}`}
                                onClick={() => {
                                    const nextExpanded = isExpanded ? null : team.id;
                                    setExpandedTeamId(nextExpanded);
                                    if (nextExpanded && ensurePlayersLoaded) {
                                        ensurePlayersLoaded(roster).catch(() => { });
                                    }
                                }}
                            >
                                <div className="team-list-card-identity">
                                    <TeamAvatar name={team.name} logoUrl={team.logoUrl} color={team.color} />
                                    <div className="team-list-card-text">
                                        <h3>{team.name}</h3>
                                        <div className="team-list-card-count">
                                            {roster.length} {roster.length === 1 ? 'Player' : 'Players'}
                                        </div>
                                    </div>
                                </div>
                                <div className="team-list-card-actions" onClick={(e) => e.stopPropagation()}>
                                    <Button
                                        type="button"
                                        variant="primary"
                                        size="small"
                                        className="team-card-action-btn team-card-action-primary"
                                        onClick={() => {
                                            const nextExpanded = isExpanded ? null : team.id;
                                            setExpandedTeamId(nextExpanded);
                                            if (nextExpanded && ensurePlayersLoaded) {
                                                ensurePlayersLoaded(roster).catch(() => { });
                                            }
                                        }}
                                    >
                                        {isExpanded ? 'Hide Roster' : 'View Roster'}
                                    </Button>
                                    {canManageTeam && (
                                        <>
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="small"
                                                className="team-card-action-btn team-card-action-edit"
                                                onClick={() => handleEditTeam(team)}
                                            >
                                                Edit
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="small"
                                                className="team-card-action-btn team-card-action-delete"
                                                onClick={() => handleDeleteTeam(team)}
                                            >
                                                Delete
                                            </Button>
                                        </>
                                    )}
                                </div>
                            </div>
                            {isExpanded && (
                                <div style={{ marginTop: '0.25rem' }}>
                                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.6rem' }}>
                                        Team Roster
                                    </div>
                                    {roster.length === 0 ? (
                                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                                            No players on this roster yet.
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                            {roster.map(pRef => {
                                                const pId = getPlayerRefId(pRef);
                                                const p = resolvePlayer(pRef, team.playerNames);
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
                                    )}
                                </div>
                            )}
                        </div>
                        );
                    })}
                </div>
            )
            }

            <ConfirmDialog
                isOpen={Boolean(teamPendingDelete)}
                title="Delete Team"
                message={teamPendingDelete ? `Delete "${teamPendingDelete.name}"? This cannot be undone.` : ''}
                confirmLabel="Delete Team"
                variant="destructive"
                isProcessing={isDeletingTeam}
                onCancel={() => setTeamPendingDelete(null)}
                onConfirm={confirmDeleteTeam}
            />
        </div >
    );
};

// players: array of { id, name, phone, verified, method, tempName, tempPhone, resolvedPlayer }
export const TeamForm = ({ onSave, onCancel, teamToEdit = null }) => {
    const [name, setName] = useState(teamToEdit?.name || '');
    const [logoUrl, setLogoUrl] = useState(teamToEdit?.logoUrl || '');
    const [isProcessingImage, setIsProcessingImage] = useState(false);
    const [players, setPlayers] = useState([
        { method: 'registered', subMethod: 'phone', tempPhone: '', tempUsername: '', tempName: '', lookupStatus: null, lookupError: '', searchResult: null, resolvedPlayer: null }
    ]);
    const playersRef = React.useRef(players);
    playersRef.current = players;
    const fileInputRef = React.useRef(null);
    const [isSaving, setIsSaving] = useState(false);
    const [dbReady, setDbReady] = useState(false);
    const [error, setError] = useState(null);
    const { showToast } = useToast();
    const [success, setSuccess] = useState(false);
    const [inviteLink, setInviteLink] = useState('');
    const [isGeneratingInvite, setIsGeneratingInvite] = useState(false);
    const [inviteCopied, setInviteCopied] = useState(false);
    const [editingPlayerIndex, setEditingPlayerIndex] = useState(null);
    const [editingPlayerSnapshot, setEditingPlayerSnapshot] = useState(null);

    useEffect(() => {
        let cancelled = false;
        const verifyExistingInvite = async () => {
            if (!teamToEdit?.id || !teamToEdit?.inviteToken) {
                setInviteLink('');
                return;
            }
            try {
                const { fetchTeamInvite } = await import('../utils/syncService');
                const existingInvite = await fetchTeamInvite(teamToEdit.inviteToken).catch(() => null);
                if (!cancelled) {
                    if (existingInvite && existingInvite.active === true && existingInvite.teamId === teamToEdit.id) {
                        setInviteLink(`${window.location.origin}${window.location.pathname}?join=${teamToEdit.id}&token=${teamToEdit.inviteToken}`);
                    } else {
                        setInviteLink('');
                    }
                }
            } catch {
                if (!cancelled) setInviteLink('');
            }
        };
        verifyExistingInvite();
        return () => { cancelled = true; };
    }, [teamToEdit?.id, teamToEdit?.inviteToken]);

    const handleGenerateInviteLink = async () => {
        if (!teamToEdit) return;
        setIsGeneratingInvite(true);
        setInviteCopied(false);
        try {
            const { generateInviteToken, fetchTeamInvite } = await import('../utils/syncService');
            let token = teamToEdit.inviteToken;
            const existingInvite = token ? await fetchTeamInvite(token).catch(() => null) : null;
            if (!token || !existingInvite) {
                token = await generateInviteToken(teamToEdit);
                if (token) {
                    await teamsDB.update({ ...teamToEdit, inviteToken: token, isDirty: 0 }, true);
                }
            }
            if (!token) {
                throw new Error("Could not generate invite link.");
            }
            const joinUrl = `${window.location.origin}${window.location.pathname}?join=${teamToEdit.id}&token=${token}`;
            setInviteLink(joinUrl);
        } catch (err) {
            console.error("Invite link generation failed:", err);
            showToast(err.message || "Could not generate invite link.", 'error');
        } finally {
            setIsGeneratingInvite(false);
        }
    };

    const handleCopyInviteLink = async () => {
        if (!inviteLink) return;
        try {
            await navigator.clipboard.writeText(inviteLink);
            setInviteCopied(true);
            setTimeout(() => setInviteCopied(false), 2000);
        } catch (err) {
            console.error("Copy failed:", err);
            showToast("Could not copy invite link.", 'error');
        }
    };

    const handleShareInviteLink = async () => {
        if (!inviteLink || !teamToEdit) return;
        try {
            if (navigator.share) {
                await navigator.share({
                    title: `Join ${teamToEdit.name}`,
                    text: `Join our team "${teamToEdit.name}" on Street Scorer!`,
                    url: inviteLink
                });
            } else {
                await handleCopyInviteLink();
            }
        } catch (err) {
            if (err?.name !== 'AbortError') {
                console.error("Share failed:", err);
                showToast(err.message || "Could not share invite link.", 'error');
            }
        }
    };

    useEffect(() => {
        const checkDB = async () => {
            try {
                const { initDB, playersDB } = await import('../utils/db');
                await initDB();

                if (teamToEdit) {
                    const mappedPlayers = [];
                    for (const pRef of teamToEdit.players) {
                        const pId = getPlayerRefId(pRef);
                        if (!pId) continue;
                        const pData = await playersDB.getById(pId);
                        const fallbackName = pData?.name
                            || teamToEdit?.playerNames?.[pId]
                            || (typeof pRef === 'object' ? pRef?.name : '')
                            || '';
                        mappedPlayers.push({
                            id: pId,
                            method: (pData?.phoneNumber || pData?.username || pData?.userUid) ? 'registered' : 'manual',
                            subMethod: pData?.phoneNumber ? 'phone' : 'username',
                            tempPhone: pData?.phoneNumber || '',
                            tempUsername: pData?.username || '',
                            tempName: fallbackName,
                            lookupStatus: (pData?.phoneNumber || pData?.username || pData?.userUid) ? 'found' : null,
                            lookupError: '',
                            searchResult: null,
                            resolvedPlayer: pData || (fallbackName ? { id: pId, name: fallbackName } : null),
                            isExisting: true
                        });
                    }
                    setPlayers(
                        mappedPlayers.length > 0
                            ? mappedPlayers
                            : [{ method: 'registered', subMethod: 'phone', tempPhone: '', tempUsername: '', tempName: '', lookupStatus: null, lookupError: '', searchResult: null, resolvedPlayer: null }]
                    );
                    setEditingPlayerIndex(null);
                    setEditingPlayerSnapshot(null);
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

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            setError('Please select a valid image file.');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setError("File is too large. Please select an image under 5MB.");
            return;
        }

        setIsProcessingImage(true);
        setError(null);
        try {
            const url = await uploadImage(file, 'teamLogos');
            setLogoUrl(url);
        } catch (error) {
            console.error('Failed to upload image:', error);
            setError('Failed to upload image. Please try again.');
        } finally {
            setIsProcessingImage(false);
        }
    };

    // handleAddPlayer unused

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

    const isPlayerAlreadyInOtherSlot = (candidateId, currentIndex) => {
        if (!candidateId) return false;
        return playersRef.current.some((slot, idx) => {
            if (idx === currentIndex) return false;
            const slotId = slot?.resolvedPlayer?.id || slot?.id;
            return slotId === candidateId;
        });
    };

    const handlePhoneLookup = async (index, phone) => {
        updatePlayer(index, {
            tempPhone: phone,
            resolvedPlayer: null,
            lookupError: '',
            lookupStatus: null
        });

        const normalized = String(phone || '').replace(/\D/g, '').slice(-10);
        if (normalized.length !== 10) return;

        updatePlayer(index, { lookupStatus: 'loading', lookupError: '' });
        try {
            const result = await lookupRegisteredPlayerByPhone(normalized);
            const currentNormalized = String(playersRef.current[index]?.tempPhone || '').replace(/\D/g, '').slice(-10);
            if (currentNormalized !== normalized) return;

            if (!result.found || !result.player) {
                updatePlayer(index, {
                    resolvedPlayer: null,
                    lookupStatus: 'not_found',
                    lookupError: result.error || 'No registered user found with this phone number.'
                });
                return;
            }

            if (isPlayerAlreadyInOtherSlot(result.player.id, index)) {
                updatePlayer(index, {
                    resolvedPlayer: null,
                    lookupStatus: 'duplicate',
                    lookupError: 'This player is already on the team.'
                });
                return;
            }

            updatePlayer(index, {
                resolvedPlayer: result.player,
                tempName: result.player.name,
                lookupStatus: 'found',
                lookupError: ''
            });
        } catch (err) {
            console.warn("Phone lookup failed:", err);
            updatePlayer(index, {
                resolvedPlayer: null,
                lookupStatus: 'error',
                lookupError: 'No registered user found with this phone number.'
            });
        }
    };

    const usernameTimersRef = React.useRef({});

    const getSearchErrorMessage = (err) => {
        const code = String(err?.code || '').toLowerCase();
        if (code.includes('unauthenticated')) {
            return 'Please sign in to search registered players.';
        }
        if (code.includes('permission-denied')) {
            return 'Unable to search players right now (permission denied).';
        }
        if (code.includes('unavailable') || code.includes('network') || (typeof navigator !== 'undefined' && !navigator.onLine)) {
            return 'Network unavailable. Please check your connection and try again.';
        }
        return err?.message || 'Unable to search registered players right now.';
    };

    const runUsernamePrefixSearch = async (index, rawUsername) => {
        const cleaned = String(rawUsername || '').trim().replace(/^@+/, '');
        if (!cleaned) {
            updatePlayer(index, { searchResults: [], searchResult: null, lookupStatus: null, lookupError: '' });
            return;
        }

        if (!auth.currentUser) {
            updatePlayer(index, {
                searchResults: [],
                searchResult: null,
                lookupStatus: 'error',
                lookupError: 'Please sign in to search registered players.'
            });
            return;
        }

        updatePlayer(index, { lookupStatus: 'loading', lookupError: '' });

        let matches = [];
        let prefixError = null;
        try {
            matches = await searchRegisteredPlayersByPrefix(cleaned, 8);
        } catch (err) {
            prefixError = err;
            console.warn("Prefix username search failed, falling back to exact lookup:", err);
        }

        let exactError = null;
        let exactMessage = '';
        if (matches.length === 0 && cleaned.length >= 3) {
            try {
                const exact = await searchRegisteredPlayerByUsername(cleaned);
                if (exact.found && exact.player) {
                    matches = [exact.player];
                } else if (exact.error) {
                    exactMessage = exact.error;
                }
            } catch (err) {
                exactError = err;
                console.warn("Exact username lookup failed:", err);
            }
        }

        const currentCleaned = String(playersRef.current[index]?.tempUsername || '').trim().replace(/^@+/, '');
        if (currentCleaned !== cleaned) return;

        if (matches.length === 0) {
            const failureErr = exactError || prefixError;
            if (failureErr) {
                updatePlayer(index, {
                    searchResults: [],
                    searchResult: null,
                    lookupStatus: 'error',
                    lookupError: getSearchErrorMessage(failureErr)
                });
                return;
            }
            updatePlayer(index, {
                searchResults: [],
                searchResult: null,
                lookupStatus: 'not_found',
                lookupError: exactMessage || 'No registered player found with this username.'
            });
            return;
        }

        updatePlayer(index, {
            searchResults: matches,
            searchResult: null,
            lookupStatus: 'searched',
            lookupError: ''
        });
    };

    const handleUsernameInputChange = (index, value) => {
        updatePlayer(index, {
            tempUsername: value,
            lookupError: '',
            searchResult: null
        });
        if (usernameTimersRef.current[index]) {
            clearTimeout(usernameTimersRef.current[index]);
        }
        const cleaned = String(value || '').trim().replace(/^@+/, '');
        if (!cleaned) {
            updatePlayer(index, { searchResults: [], lookupStatus: null, lookupError: '' });
            return;
        }
        usernameTimersRef.current[index] = setTimeout(() => {
            runUsernamePrefixSearch(index, value);
        }, 220);
    };

    const handleUsernameSearch = async (index) => {
        if (usernameTimersRef.current[index]) {
            clearTimeout(usernameTimersRef.current[index]);
        }
        const rawUsername = playersRef.current[index]?.tempUsername || '';
        await runUsernamePrefixSearch(index, rawUsername);
    };

    const handleSelectSearchedPlayer = (index, player) => {
        if (!player?.id) return;
        if (isPlayerAlreadyInOtherSlot(player.id, index)) {
            updatePlayer(index, {
                resolvedPlayer: null,
                lookupStatus: 'duplicate',
                lookupError: 'This player is already on the team.'
            });
            return;
        }
        updatePlayer(index, {
            resolvedPlayer: player,
            tempName: player.name,
            searchResult: null,
            searchResults: [],
            lookupStatus: 'found',
            lookupError: ''
        });
    };

    // handleLinkLookup unused

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isSaving || success) return;
        setError(null);

        if (teamToEdit) {
            const uid = auth.currentUser?.uid;
            const isOwner = uid ? Boolean(teamToEdit.ownerUid && teamToEdit.ownerUid === uid) : !teamToEdit.ownerUid;
            if (!isOwner) {
                setError("Only the team owner can edit this team.");
                return;
            }
        }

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
            const playerName = (p.tempName || p.resolvedPlayer?.name || '').trim();
            if (p.method === 'registered' || p.method === 'phone') {
                return Boolean(p.resolvedPlayer?.id);
            }
            if (p.method === 'link') {
                return Boolean(p.resolvedPlayer?.id);
            }
            return Boolean(playerName);
        });

        if (validPlayersInput.length < 2) {
            setError("At least 2 valid players are required.");
            return;
        }

        setIsSaving(true);
        try {
            const { playersDB, teamsDB } = await import('../utils/db');
            const playerIds = [];
            const formPlayerNames = {};
            const registeredMemberUids = [];

            for (const pInput of validPlayersInput) {
                if (pInput.method === 'registered' || pInput.method === 'phone') {
                    if (pInput.resolvedPlayer?.id && !playerIds.includes(pInput.resolvedPlayer.id)) {
                        const rPlayer = pInput.resolvedPlayer;
                        playerIds.push(rPlayer.id);
                        if (rPlayer.name) formPlayerNames[rPlayer.id] = rPlayer.name;
                        if (rPlayer.memberUid) registeredMemberUids.push(rPlayer.memberUid);
                    }
                } else if (pInput.method === 'link') {
                    if (pInput.resolvedPlayer?.id && !playerIds.includes(pInput.resolvedPlayer.id)) {
                        playerIds.push(pInput.resolvedPlayer.id);
                        if (pInput.resolvedPlayer.name) formPlayerNames[pInput.resolvedPlayer.id] = pInput.resolvedPlayer.name;
                    }
                } else if (pInput.isExisting && pInput.id) {
                    const existingName = (pInput.tempName || pInput.resolvedPlayer?.name || '').trim();
                    if (!playerIds.includes(pInput.id)) {
                        playerIds.push(pInput.id);
                    }
                    if (existingName) formPlayerNames[pInput.id] = existingName;
                } else {
                    // Manual entry - always new ID for now as per "Never silently reuse IDs"
                    const newId = generateId();
                    const newName = (pInput.tempName || '').trim();
                    const newPlayer = {
                        id: newId,
                        name: newName,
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
                    if (newName) formPlayerNames[newId] = newName;
                }
            }

            let mergedPlayers = dedupeTeamPlayers(playerIds.map(id => ({ id, role: 'player' })));
            let mergedMemberUids = Array.from(new Set([
                teamToEdit?.ownerUid || auth.currentUser?.uid,
                ...(Array.isArray(teamToEdit?.memberUids) ? teamToEdit.memberUids : []),
                ...registeredMemberUids
            ].filter(Boolean)));
            let mergedPlayerNames = {
                ...(teamToEdit?.playerNames || {}),
                ...formPlayerNames
            };

            if (teamToEdit && auth.currentUser) {
                const cloudTeam = await fetchTeamById(teamToEdit.id).catch(() => null);
                if (cloudTeam) {
                    const initialIds = new Set((teamToEdit.players || []).map(getPlayerRefId).filter(Boolean));
                    const remoteAdditions = (cloudTeam.players || []).filter(ref => {
                        const id = getPlayerRefId(ref);
                        return id && !initialIds.has(id);
                    });
                    mergedPlayers = dedupeTeamPlayers([...mergedPlayers, ...remoteAdditions]);
                    mergedMemberUids = Array.from(new Set([
                        ...mergedMemberUids,
                        ...(Array.isArray(cloudTeam.memberUids) ? cloudTeam.memberUids : [])
                    ].filter(Boolean)));
                    mergedPlayerNames = {
                        ...(cloudTeam.playerNames || {}),
                        ...mergedPlayerNames
                    };
                }
            }

            const team = {
                ...(teamToEdit || {}),
                id: teamToEdit?.id || generateId(),
                name: trimmedName,
                logoUrl: logoUrl.trim(),
                color: teamToEdit?.color || 'var(--primary)',
                ownerUid: teamToEdit?.ownerUid || null,
                players: mergedPlayers, // Standard structure: {id, role}
                playerNames: mergedPlayerNames,
                memberPlayerIds: mergedPlayers.map(p => p.id),
                memberUids: mergedMemberUids,
                updatedAt: Date.now()
            };

            if (teamToEdit) {
                const [localTournaments, localPlayers] = await Promise.all([
                    tournamentsDB.getAll().catch(() => []),
                    playersDB.getAll().catch(() => [])
                ]);
                for (const tour of localTournaments || []) {
                    if ((tour.teams || []).some(t => t.id === team.id)) {
                        const candidateTour = {
                            ...tour,
                            teams: (tour.teams || []).map(t => (t.id === team.id ? team : t))
                        };
                        await assertUniqueRegisteredTournamentPlayers(candidateTour, localPlayers);
                    }
                }
            }

            if (!teamToEdit) {
                team.createdAt = Date.now();
                console.log("[TeamForm] Adding team:", team);
                await teamsDB.add(team);
            } else {
                console.log("[TeamForm] Updating team:", team);
                await teamsDB.update(team);
            }

            if (onSave) {
                await onSave(team);
            }
            setSuccess(true);

        } catch (err) {
            console.error("Save error:", err);
            setError(err?.message || "Failed to save team. Please check your data.");
        } finally {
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
                    <label style={{ display: 'block', marginBottom: '0.8rem', fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>Team Logo</label>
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

                    {players.map((p, index) => {
                        const isExistingReadOnly = Boolean(p.isExisting) && editingPlayerIndex !== index;
                        const isEditingExisting = Boolean(p.isExisting) && editingPlayerIndex === index;
                        const displayPlayerName = (p.resolvedPlayer?.name || p.tempName || 'Unnamed Player').trim();
                        const displayPlayerMeta = p.resolvedPlayer?.username
                            ? `@${p.resolvedPlayer.username}`
                            : (p.method === 'registered' || p.method === 'phone')
                                ? 'Registered Player'
                                : 'Manual Player';

                        if (isExistingReadOnly) {
                            return (
                                <div
                                    key={p.id || index}
                                    className="glass-card"
                                    style={{
                                        marginBottom: '0.85rem',
                                        padding: '14px 16px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '12px'
                                    }}
                                >
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                        <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {displayPlayerName}
                                        </div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                            {displayPlayerMeta}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            disabled={isSaving || success}
                                            onClick={() => {
                                                setEditingPlayerSnapshot({
                                                    ...p,
                                                    resolvedPlayer: p.resolvedPlayer ? { ...p.resolvedPlayer } : null
                                                });
                                                setEditingPlayerIndex(index);
                                            }}
                                            style={{ width: 'auto', padding: '6px 12px', fontSize: '0.78rem' }}
                                        >
                                            Edit
                                        </Button>
                                        {players.length > 2 && (
                                            <button
                                                type="button"
                                                disabled={isSaving || success}
                                                onClick={() => {
                                                    setPlayers(prev => prev.filter((_, i) => i !== index));
                                                    if (editingPlayerIndex !== null && editingPlayerIndex > index) {
                                                        setEditingPlayerIndex(prev => prev - 1);
                                                    }
                                                }}
                                                style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', color: 'var(--error)', fontSize: '0.78rem', fontWeight: 600, padding: '6px 10px', cursor: 'pointer' }}
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        }

                        return (
                        <div key={p.id || index} className="glass-card" style={{ marginBottom: '1.5rem', padding: '20px' }}>
                            <div style={{ display: 'flex', gap: '8px', marginBottom: '1rem' }}>
                                <button
                                    type="button"
                                    onClick={() => updatePlayer(index, { method: 'registered', subMethod: p.subMethod || 'phone', lookupError: '' })}
                                    style={{ flex: 1, padding: '8px', borderRadius: '8px', border: '1px solid', borderColor: (p.method === 'registered' || p.method === 'phone') ? 'var(--primary)' : 'var(--card-gray)', background: (p.method === 'registered' || p.method === 'phone') ? 'var(--primary)' : 'var(--surface-subtle)', color: (p.method === 'registered' || p.method === 'phone') ? '#ffffff' : 'var(--text-primary)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
                                >
                                    Add Player
                                </button>
                                <button
                                    type="button"
                                    onClick={() => updatePlayer(index, { method: 'manual' })}
                                    style={{ flex: 1, padding: '8px', borderRadius: '8px', border: '1px solid', borderColor: p.method === 'manual' ? 'var(--primary)' : 'var(--card-gray)', background: p.method === 'manual' ? 'var(--primary)' : 'var(--surface-subtle)', color: p.method === 'manual' ? '#ffffff' : 'var(--text-primary)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
                                >
                                    Add Manually
                                </button>
                                <button
                                    type="button"
                                    onClick={() => updatePlayer(index, { method: 'link' })}
                                    style={{ flex: 1, padding: '8px', borderRadius: '8px', border: '1px solid', borderColor: p.method === 'link' ? 'var(--primary)' : 'var(--card-gray)', background: p.method === 'link' ? 'var(--primary)' : 'var(--surface-subtle)', color: p.method === 'link' ? '#ffffff' : 'var(--text-primary)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
                                >
                                    By Link
                                </button>
                            </div>

                            {(p.method === 'registered' || p.method === 'phone') ? (
                                <div>
                                    <div style={{ display: 'flex', gap: '6px', marginBottom: '0.85rem' }}>
                                        <button
                                            type="button"
                                            onClick={() => updatePlayer(index, { subMethod: 'phone', lookupError: '', searchResult: null })}
                                            style={{ flex: 1, padding: '7px 8px', borderRadius: '8px', border: '1px solid', borderColor: (p.subMethod || 'phone') === 'phone' ? 'rgba(14, 122, 61, 0.35)' : 'var(--card-gray)', background: (p.subMethod || 'phone') === 'phone' ? 'rgba(14, 122, 61, 0.1)' : 'var(--surface-subtle)', color: (p.subMethod || 'phone') === 'phone' ? 'var(--primary-dark)' : 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}
                                        >
                                            Add by Phone Number
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => updatePlayer(index, { subMethod: 'username', lookupError: '', searchResult: null })}
                                            style={{ flex: 1, padding: '7px 8px', borderRadius: '8px', border: '1px solid', borderColor: p.subMethod === 'username' ? 'rgba(14, 122, 61, 0.35)' : 'var(--card-gray)', background: p.subMethod === 'username' ? 'rgba(14, 122, 61, 0.1)' : 'var(--surface-subtle)', color: p.subMethod === 'username' ? 'var(--primary-dark)' : 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}
                                        >
                                            Search Registered Players
                                        </button>
                                    </div>

                                    {(p.subMethod || 'phone') === 'phone' ? (
                                        <div>
                                            <Input
                                                type="tel"
                                                placeholder="Enter Registered Phone Number (10 digits)"
                                                value={p.tempPhone || ''}
                                                onChange={(e) => handlePhoneLookup(index, e.target.value)}
                                                disabled={isSaving || success}
                                            />
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                                            <div style={{ flex: 1 }}>
                                                <Input
                                                    placeholder="Type @username to search"
                                                    value={p.tempUsername || ''}
                                                    onChange={(e) => handleUsernameInputChange(index, e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            handleUsernameSearch(index);
                                                        }
                                                    }}
                                                    disabled={isSaving || success}
                                                />
                                            </div>
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                onClick={() => handleUsernameSearch(index)}
                                                disabled={isSaving || success || p.lookupStatus === 'loading'}
                                                style={{ padding: '12px 16px', fontSize: '0.82rem' }}
                                            >
                                                {p.lookupStatus === 'loading' ? '...' : 'Search'}
                                            </Button>
                                        </div>
                                    )}

                                    {p.lookupStatus === 'loading' && (
                                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                                            Searching registered players...
                                        </div>
                                    )}

                                    {(p.searchResults?.length > 0 ? p.searchResults : (p.searchResult ? [p.searchResult] : [])).length > 0 && (
                                        <div style={{ display: 'grid', gap: '6px', marginBottom: '0.5rem' }}>
                                            {(p.searchResults?.length > 0 ? p.searchResults : [p.searchResult]).map((candidate) => (
                                                <div key={candidate.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '10px', background: 'var(--surface-subtle)', borderRadius: '8px', border: '1px solid var(--card-gray)', color: 'var(--text-primary)' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                        <TeamAvatar name={candidate.name} logoUrl={candidate.profilePhotoUrl} size="36px" fontSize="0.95rem" />
                                                        <div>
                                                            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{candidate.name}</div>
                                                            {candidate.username && (
                                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>@{candidate.username}</div>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        size="small"
                                                        onClick={() => handleSelectSearchedPlayer(index, candidate)}
                                                        style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                                                    >
                                                        Add to Team
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {p.resolvedPlayer && (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px', background: 'rgba(34, 197, 94, 0.1)', borderRadius: '8px', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
                                            <span style={{ fontSize: '1.2rem' }}>👤</span>
                                            <div>
                                                <div style={{ fontWeight: 'bold' }}>{p.resolvedPlayer.name}</div>
                                                <div style={{ fontSize: '0.7rem', color: '#22c55e' }}>
                                                    {p.resolvedPlayer.username ? `@${p.resolvedPlayer.username} · ` : ''}✓ Registered Player
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {p.lookupError && (
                                        <div style={{ fontSize: '0.8rem', color: 'var(--error)', marginTop: '0.4rem' }}>
                                            {p.lookupError}
                                        </div>
                                    )}
                                </div>
                            ) : p.method === 'link' ? (
                                <div style={{ textAlign: 'center', padding: '1rem', background: 'var(--surface-subtle)', borderRadius: '12px', border: '1px dashed var(--card-gray)', color: 'var(--text-primary)' }}>
                                    <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🔗</div>
                                    <h4 style={{ margin: '0 0 0.5rem 0' }}>Invite Player by Link</h4>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                                        Share a secure link for a player to join this team directly.
                                    </p>

                                    {!teamToEdit ? (
                                        <p style={{ fontSize: '0.8rem', color: 'var(--accent)', fontWeight: 600, margin: 0 }}>
                                            Save your team before creating an invitation link.
                                        </p>
                                    ) : !inviteLink ? (
                                        <Button
                                            type="button"
                                            variant="primary"
                                            style={{ width: '100%' }}
                                            disabled={isGeneratingInvite}
                                            onClick={handleGenerateInviteLink}
                                        >
                                            {isGeneratingInvite ? 'Generating...' : 'Generate Invite Link'}
                                        </Button>
                                    ) : (
                                        <div style={{ display: 'grid', gap: '0.75rem' }}>
                                            <div style={{
                                                fontSize: '0.75rem',
                                                color: 'var(--text-secondary)',
                                                background: 'var(--light)',
                                                border: '1px solid var(--glass-border)',
                                                borderRadius: '8px',
                                                padding: '8px 10px',
                                                wordBreak: 'break-all',
                                                textAlign: 'left'
                                            }}>
                                                {inviteLink}
                                            </div>
                                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    style={{ flex: 1 }}
                                                    onClick={handleCopyInviteLink}
                                                >
                                                    {inviteCopied ? '✓ Copied' : 'Copy'}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="primary"
                                                    style={{ flex: 1 }}
                                                    onClick={handleShareInviteLink}
                                                >
                                                    Share
                                                </Button>
                                            </div>
                                        </div>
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

                            {isEditingExisting && (
                                <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                                    <Button
                                        type="button"
                                        variant="primary"
                                        disabled={isSaving || success || ((p.method === 'registered' || p.method === 'phone' || p.method === 'link') ? !p.resolvedPlayer?.id : !(p.tempName || '').trim())}
                                        onClick={() => {
                                            if (p.method === 'manual' && p.resolvedPlayer) {
                                                updatePlayer(index, {
                                                    resolvedPlayer: { ...p.resolvedPlayer, name: (p.tempName || '').trim() }
                                                });
                                            }
                                            setEditingPlayerIndex(null);
                                            setEditingPlayerSnapshot(null);
                                        }}
                                        style={{ flex: 1, padding: '8px 12px', fontSize: '0.82rem' }}
                                    >
                                        Save
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={isSaving || success}
                                        onClick={() => {
                                            if (editingPlayerSnapshot) {
                                                updatePlayer(index, editingPlayerSnapshot);
                                            }
                                            setEditingPlayerIndex(null);
                                            setEditingPlayerSnapshot(null);
                                        }}
                                        style={{ flex: 1, padding: '8px 12px', fontSize: '0.82rem' }}
                                    >
                                        Cancel
                                    </Button>
                                </div>
                            )}

                            {players.length > 2 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPlayers(prev => prev.filter((_, i) => i !== index));
                                        if (editingPlayerIndex === index) {
                                            setEditingPlayerIndex(null);
                                            setEditingPlayerSnapshot(null);
                                        } else if (editingPlayerIndex !== null && editingPlayerIndex > index) {
                                            setEditingPlayerIndex(prev => prev - 1);
                                        }
                                    }}
                                    style={{ background: 'none', border: 'none', color: 'var(--error)', fontSize: '0.75rem', marginTop: '12px', cursor: 'pointer' }}
                                >
                                    Remove Player
                                </button>
                            )}
                        </div>
                        );
                    })}

                    {!isSaving && !success && (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setPlayers(prev => [
                                ...prev,
                                {
                                    method: prev[prev.length - 1]?.method === 'manual' ? 'manual' : 'registered',
                                    subMethod: 'phone',
                                    tempPhone: '',
                                    tempUsername: '',
                                    tempName: '',
                                    lookupStatus: null,
                                    lookupError: '',
                                    searchResult: null,
                                    resolvedPlayer: null,
                                    isNew: true
                                }
                            ])}
                            style={{ width: '100%', marginBottom: '2rem' }}
                        >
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
