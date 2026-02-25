import React, { useState, useEffect } from 'react';
import { Button, Card, Input, EmptyState, TeamAvatar } from '../components/Common';
import { playersDB, teamsDB } from '../utils/db';
import { fetchTeamById, joinTeamWithToken } from '../utils/syncService';
import { generateId } from '../utils/utils';

export const JoinTeam = ({ teamId, token, onFinish }) => {
    const [team, setTeam] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [joining, setJoining] = useState(false);
    const [myPlayers, setMyPlayers] = useState([]);
    const [selectedPlayerId, setSelectedPlayerId] = useState('');
    const [newPlayerName, setNewPlayerName] = useState('');

    useEffect(() => {
        const loadInitialData = async () => {
            console.log("[JoinTeam] Loading join data for Team:", teamId, "with Token:", token);
            try {
                if (!teamId || !token) throw new Error("Missing team ID or invite token in URL.");

                // 1. Validate team and token
                const teamData = await fetchTeamById(teamId);
                console.log("[JoinTeam] Firestore team result:", teamData);

                if (!teamData) throw new Error("Team not found in cloud. Make sure the admin has synced the team.");
                if (teamData.inviteToken !== token) {
                    console.warn("[JoinTeam] Token mismatch. Expected:", teamData.inviteToken, "Got:", token);
                    throw new Error("This invite link has expired or is invalid.");
                }
                setTeam(teamData);

                // 2. Load local players to offer choice
                const localPlayers = await playersDB.getAll();
                setMyPlayers(localPlayers || []);
                if (localPlayers.length > 0) {
                    setSelectedPlayerId(localPlayers[0].id);
                }
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };
        loadInitialData();
    }, [teamId, token]);

    const handleJoin = async () => {
        if (!selectedPlayerId && !newPlayerName.trim()) {
            alert("Please select or enter a player name.");
            return;
        }

        setJoining(true);
        try {
            let pId = selectedPlayerId;

            // Create new player if needed
            if (!pId) {
                pId = generateId();
                const newPlayer = {
                    id: pId,
                    name: newPlayerName.trim(),
                    isVerified: false,
                    ownerUid: null,
                    createdAt: Date.now(),
                    stats: {
                        batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
                        bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
                    },
                    badges: [],
                    isDirty: 1
                };
                await playersDB.save(newPlayer);
            }

            // Join in Cloud
            const result = await joinTeamWithToken(teamId, token, pId);

            if (result.status === 'success' || result.status === 'already_member') {
                // Update local DB with latest team data
                // Set isDirty to 0 to prevent re-sync loop as requested
                await teamsDB.save({ ...result.team, isDirty: 0 }, true);

                alert(result.status === 'already_member' ? "You are already a member of this team!" : "Success! You have joined the team.");
                onFinish();
            }
        } catch (err) {
            console.error("Join failed:", err);
            alert("Failed to join: " + err.message);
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

    return (
        <div className="join-team-screen" style={{ padding: '1.5rem', maxWidth: '500px', margin: '0 auto' }}>
            <Card style={{ textAlign: 'center', padding: '2rem' }}>
                <TeamAvatar name={team.name} logoUrl={team.logoUrl} size="80px" fontSize="2rem" />
                <h2 style={{ marginTop: '1rem', marginBottom: '0.5rem' }}>Join {team.name}</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '2rem' }}>
                    You've been invited to join this team. Select your player profile to continue.
                </p>

                <div style={{ textAlign: 'left', marginBottom: '2rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.8rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Select Player Profile</label>
                    <select
                        value={selectedPlayerId}
                        onChange={(e) => setSelectedPlayerId(e.target.value)}
                        style={{ width: '100%', padding: '12px', background: 'var(--surface-light)', border: '1px solid var(--glass-border)', color: 'var(--text-primary)', borderRadius: '8px', marginBottom: '1rem' }}
                        disabled={joining}
                    >
                        {myPlayers.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                        <option value="">+ Create New Profile</option>
                    </select>

                    {!selectedPlayerId && (
                        <Input
                            placeholder="Enter Your Name"
                            value={newPlayerName}
                            onChange={(e) => setNewPlayerName(e.target.value)}
                            disabled={joining}
                        />
                    )}
                </div>

                <div style={{ display: 'flex', gap: '1rem' }}>
                    <Button variant="secondary" onClick={onFinish} style={{ flex: 1 }} disabled={joining}>Cancel</Button>
                    <Button variant="primary" onClick={handleJoin} style={{ flex: 1 }} disabled={joining}>
                        {joining ? 'Joining...' : 'Join Team'}
                    </Button>
                </div>
            </Card>
        </div>
    );
};
