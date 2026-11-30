const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const toPercentPair = (teamAId, teamBId, favoredTeamId, favoredProbability) => {
    const normalized = clamp(favoredProbability, 1, 99);
    if (favoredTeamId === teamAId) {
        return { teamA: normalized, teamB: 100 - normalized };
    }
    return { teamA: 100 - normalized, teamB: normalized };
};

export const calculateWinProbability = (match) => {
    if (!match?.innings?.length || !match?.teamA?.id || !match?.teamB?.id) {
        return { teamA: 50, teamB: 50, phaseLabel: 'Win Probability' };
    }

    if (match.status === 'COMPLETED') {
        if (match.winnerId === match.teamA.id) return { teamA: 100, teamB: 0, phaseLabel: 'Match Result' };
        if (match.winnerId === match.teamB.id) return { teamA: 0, teamB: 100, phaseLabel: 'Match Result' };
        return { teamA: 50, teamB: 50, phaseLabel: 'Match Result' };
    }

    const innings = match.innings[match.currentInningsIndex ?? 0];
    if (!innings) return { teamA: 50, teamB: 50, phaseLabel: 'Win Probability' };

    const oversLimit = Number(match.oversPerInnings) || 20;
    const totalBallsLimit = oversLimit * 6;
    const progress = clamp((innings.totalBalls || 0) / totalBallsLimit, 0, 1);
    const battingTeam = innings.battingTeamId === match.teamA.id ? match.teamA : match.teamB;
    const bowlingTeam = innings.bowlingTeamId === match.teamA.id ? match.teamA : match.teamB;
    const maxWickets = Math.max((battingTeam?.players?.length || 11) - 1, 1);
    const wicketsInHand = clamp(maxWickets - (innings.totalWickets || 0), 0, maxWickets);
    const currentRate = innings.totalBalls > 0 ? (innings.totalRuns / (innings.totalBalls / 6)) : 0;

    if ((match.currentInningsIndex ?? 0) === 0) {
        const oversRemaining = Math.max(0, oversLimit - ((innings.totalBalls || 0) / 6));
        const wicketsFactor = 0.72 + ((wicketsInHand / maxWickets) * 0.56);
        const accelerationFactor = 0.9 + (progress * 0.35);
        const projectedTotal = innings.totalRuns + (currentRate * oversRemaining * wicketsFactor * accelerationFactor);
        const parScore = oversLimit * 8;
        const projectedEdge = projectedTotal - parScore;
        const rawProbability = 50 + (projectedEdge * 1.35);
        const confidence = 0.35 + (progress * 0.65);
        const battingProbability = 50 + ((rawProbability - 50) * confidence);
        const { teamA, teamB } = toPercentPair(
            match.teamA.id,
            match.teamB.id,
            battingTeam?.id,
            battingProbability
        );

        return { teamA, teamB, phaseLabel: 'Projected Win %' };
    }

    const target = (match.innings[0]?.totalRuns || 0) + 1;
    const runsNeeded = Math.max(0, target - (innings.totalRuns || 0));
    const ballsRemaining = Math.max(0, totalBallsLimit - (innings.totalBalls || 0));

    if (runsNeeded === 0) {
        return toPercentPair(match.teamA.id, match.teamB.id, battingTeam?.id, 100);
    }

    if (ballsRemaining === 0 || wicketsInHand === 0) {
        return toPercentPair(match.teamA.id, match.teamB.id, bowlingTeam?.id, 100);
    }

    const requiredRate = runsNeeded / (ballsRemaining / 6);
    const rateEdge = currentRate - requiredRate;
    const wicketsEdge = ((wicketsInHand / maxWickets) - 0.5) * 26;
    const resourceEdge = (((ballsRemaining / totalBallsLimit) - 0.5) * 10);
    const chaseScore = 50 + (rateEdge * 10.5) + wicketsEdge + resourceEdge;
    const { teamA, teamB } = toPercentPair(
        match.teamA.id,
        match.teamB.id,
        battingTeam?.id,
        chaseScore
    );

    return { teamA, teamB, phaseLabel: 'Win Probability' };
};
