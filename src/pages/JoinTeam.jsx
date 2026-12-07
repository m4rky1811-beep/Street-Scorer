import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { Button, Card, Input, EmptyState, TeamAvatar } from '../components/Common';
import { playersDB, teamsDB } from '../utils/db';
import { fetchTeamInvite, fetchTeamById, joinTeamWithInvite, syncPlayer, dedupeTeamPlayers } from '../utils/syncService';
import { generateId } from '../utils/utils';
import { auth, db } from '../firebase';

export const JoinTeam = ({ teamId, token, user = null, userProfile = null, onProfileUpdated, onFinish }) => {
    const [invite, setInvite] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [joining, setJoining] = useState(false);
    const [myPlayer, setMyPlayer] = useState(null);
    const [resolvedProfile, setResolvedProfile] = useState(userProfile);
    const [newPlayerName, setNewPlayerName] = useState('');
    const [joinError, setJoinError] = useState('');
    const [joinedSuccess, setJoinedSuccess] = useState(false);

    useEffect(() => {
        let cancelled = false;

        const loadInitialData = async () => {
            try {
                const currentUser = user || auth.currentUser;
                if (!teamId || !token) throw new Error("Missing team ID or invite token in URL.");
                if (!currentUser) throw new Error("Please sign in first to view this team invitation.");

                // 1. Validate invitation preview via token (never reads private team roster)
                const inviteData = await fetchTeamInvite(token);
                if (!inviteData || inviteData.active !== true || inviteData.teamId !== teamId) {
                    throw new Error("This invite link is invalid, expired, or has been deactivated.");
                }
                if (cancelled) return;
                setInvite(inviteData);

                // 2. Resolve ONLY the authenticated user's own linked player profile
                let effectiveProfile = userProfile;
                if (!effectiveProfile) {
                    const userSnap = await getDoc(doc(db, 'users', currentUser.uid)).catch(() => null);
                    if (userSnap?.exists()) {
                        effectiveProfile = userSnap.data();
                    }
                }
                if (cancelled) return;
                setResolvedProfile(effectiveProfile || null);

                const linkedPlayer = await playersDB.resolveForUser(currentUser, effectiveProfile);
                if (cancelled) return;

                if (linkedPlayer) {
                    setMyPlayer(linkedPlayer);
                } else {
                    setMyPlayer(null);
                    setNewPlayerName(effectiveProfile?.fullName || currentUser.displayName || '');
                }
            } catch (err) {
                if (cancelled) return;
                const msg = err?.code === 'permission-denied' || String(err?.message || '').includes('insufficient permissions')
                    ? "Unable to verify this invite link. It may have expired or been replaced. Please ask the team owner for a new invite link."
                    : (err?.message || "This invite link is invalid or expired.");
                setError(msg);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        loadInitialData();

        return () => {
            cancelled = true;
        };
    }, [teamId, token, user, userProfile]);

    const handleJoin = async () => {
        const currentUser = user || auth.currentUser;
        setJoinError('');
        if (!currentUser?.uid) {
            setJoinError("Please sign in first to join this team.");
            return;
        }

        const uid = currentUser.uid;
        const trimmedNewName = newPlayerName.trim();

        setJoining(true);
        try {
            // Re-verify the authenticated user's player directly (never trust UI state alone)
            let player = await playersDB.resolveForUser(currentUser, resolvedProfile);

            if (player) {
                if (player.userUid && player.userUid !== uid) {
                    throw new Error("This player profile is linked to another account.");
                }
                if (!player.userUid && player.ownerUid && player.ownerUid !== uid) {
                    throw new Error("This player profile belongs to another account.");
                }
                if (!player.userUid || !player.ownerUid || player.isDirty) {
                    player = {
                        ...player,
                        userUid: uid,
                        ownerUid: player.ownerUid || uid,
                        isDirty: 0
                    };
                    await playersDB.save(player, true);
                    await syncPlayer(player);
                }
            } else {
                if (!trimmedNewName) {
                    setJoinError("Please enter your player name to create your profile.");
                    setJoining(false);
                    return;
                }
                const newId = generateId();
                player = {
                    id: newId,
                    name: trimmedNewName,
                    isVerified: false,
                    userUid: uid,
                    ownerUid: uid,
                    createdAt: Date.now(),
                    stats: {
                        batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
                        bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
                    },
                    badges: []
                };
                await playersDB.save({ ...player, isDirty: 0 }, true);
                await syncPlayer(player);
                setMyPlayer(player);
            }

            // Ensure users/{uid}.linkedPlayerId points to this player
            if (resolvedProfile?.linkedPlayerId !== player.id) {
                const updatedProfile = {
                    ...(resolvedProfile || {}),
                    uid,
                    linkedPlayerId: player.id,
                    updatedAt: Date.now()
                };
                await setDoc(doc(db, 'users', uid), {
                    linkedPlayerId: player.id,
                    updatedAt: Date.now()
                }, { merge: true });
                setResolvedProfile(updatedProfile);
                if (onProfileUpdated) onProfileUpdated(updatedProfile);
            }

            // Directly add the authenticated user's player to the team roster in Firestore
            const result = await joinTeamWithInvite({
                teamId,
                token,
                playerId: player.id
            });

            // Fetch the complete team document (now permitted as a member) and save to local IndexedDB
            const fullTeam = await fetchTeamById(teamId).catch(() => null);
            if (fullTeam) {
                await teamsDB.update({
                    ...fullTeam,
                    players: dedupeTeamPlayers(fullTeam.players || []),
                    playerNames: {
                        ...(fullTeam.playerNames || {}),
                        ...(player.name ? { [player.id]: player.name } : {})
                    },
                    isDirty: 0
                }, true);
            } else {
                const localTeams = await teamsDB.getAll();
                const existingLocalTeam = (localTeams || []).find(t => t.id === teamId);
                if (existingLocalTeam) {
                    const mergedPlayers = dedupeTeamPlayers([
                        ...(existingLocalTeam.players || []),
                        { id: player.id, role: 'player' }
                    ]);
                    await teamsDB.update({
                        ...existingLocalTeam,
                        players: mergedPlayers,
                        playerNames: {
                            ...(existingLocalTeam.playerNames || {}),
                            ...(player.name ? { [player.id]: player.name } : {})
                        },
                        updatedAt: Date.now(),
                        isDirty: 0
                    }, true);
                } else {
                    const inviteData = result.invite || invite;
                    await teamsDB.update({
                        id: teamId,
                        name: inviteData?.teamName || 'Team',
                        logoUrl: inviteData?.teamLogoUrl || '',
                        ownerUid: inviteData?.ownerUid || null,
                        players: [{ id: player.id, role: 'player' }],
                        playerNames: player.name ? { [player.id]: player.name } : {},
                        inviteToken: token,
                        updatedAt: Date.now(),
                        isDirty: 0
                    }, true);
                }
            }

            setMyPlayer(player);
            setJoinedSuccess(true);
        } catch (err) {
            console.error("Join team failed:", err);
            const msg = err?.code === 'permission-denied' || String(err?.message || '').includes('insufficient permissions')
                ? "Unable to join this team. The invite link may be expired, deactivated, or invalid."
                : (err?.message || "Could not join team.");
            setJoinError("Failed to join team: " + msg);
        } finally {
            setJoining(false);
        }
    };

    if (loading) return <div style={{ padding: '2rem', textAlign: 'center' }}>Validating invite...</div>;
    if (error) return (
        <div style={{ padding: '2rem' }}>
            <EmptyState icon="❌" title="Invalid Invite" description={error}>
                <Button onClick={onFinish}>Go Back</Button>
            </EmptyState>
        </div>
    );

    if (joinedSuccess) return (
        <div className="join-team-screen" style={{ padding: '1.5rem', maxWidth: '500px', margin: '0 auto' }}>
            <Card style={{ textAlign: 'center', padding: '2rem' }}>
                <TeamAvatar name={invite.teamName} logoUrl={invite.teamLogoUrl} size="80px" fontSize="2rem" />
                <div style={{ fontSize: '2rem', marginTop: '1rem' }}>✅</div>
                <h2 style={{ marginTop: '0.5rem', marginBottom: '0.5rem' }}>Joined {invite.teamName}!</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '2rem' }}>
                    {myPlayer?.name ? `${myPlayer.name} has been added to the team roster.` : 'You have been added to the team roster.'}
                </p>
                <Button variant="primary" onClick={onFinish} style={{ width: '100%' }}>
                    Done
                </Button>
            </Card>
        </div>
    );

    return (
        <div className="join-team-screen" style={{ padding: '1.5rem', maxWidth: '500px', margin: '0 auto' }}>
            <Card style={{ textAlign: 'center', padding: '2rem' }}>
                <TeamAvatar name={invite.teamName} logoUrl={invite.teamLogoUrl} size="80px" fontSize="2rem" />
                <h2 style={{ marginTop: '1rem', marginBottom: '0.5rem' }}>Join {invite.teamName}</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
                    {myPlayer
                        ? "You've been invited to join this team with your player profile."
                        : "Create your player profile to send a join request to this team."}
                </p>

                {myPlayer ? (
                    <div style={{
                        textAlign: 'left',
                        marginBottom: '2rem',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        background: 'var(--surface-subtle)',
                        border: '1px solid var(--card-gray)',
                        color: 'var(--text-primary)'
                    }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                            Joining As
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                            👤 {myPlayer.name}
                        </div>
                    </div>
                ) : (
                    <div style={{ textAlign: 'left', marginBottom: '2rem' }}>
                        <label style={{ display: 'block', marginBottom: '0.6rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            Your Player Profile Name
                        </label>
                        <Input
                            placeholder="Enter Your Name"
                            value={newPlayerName}
                            onChange={(e) => {
                                setNewPlayerName(e.target.value);
                                if (joinError) setJoinError('');
                            }}
                            disabled={joining}
                        />
                    </div>
                )}

                {joinError && (
                    <div className="error-banner" role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--error)', padding: '10px 12px', borderRadius: '8px', marginBottom: '1rem', border: '1px solid var(--error)', fontSize: '0.85rem', textAlign: 'left' }}>
                        {joinError}
                    </div>
                )}

                <div style={{ display: 'flex', gap: '1rem' }}>
                    <Button variant="secondary" onClick={onFinish} style={{ flex: 1 }} disabled={joining}>Cancel</Button>
                    <Button variant="primary" onClick={handleJoin} style={{ flex: 1 }} disabled={joining}>
                        {joining ? 'Joining...' : myPlayer ? 'Join Team' : 'Create Profile & Join'}
                    </Button>
                </div>
            </Card>
        </div>
    );
};
