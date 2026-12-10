import React from 'react';

const iconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true
};

const renderNumberBadge = (text) => (
  <svg {...iconProps}>
    <circle cx="12" cy="12" r="9" />
    <text
      x="12"
      y="15.5"
      textAnchor="middle"
      fill="currentColor"
      stroke="none"
      fontSize={text.length >= 3 ? '8' : '10'}
      fontWeight="800"
      fontFamily="system-ui, -apple-system, sans-serif"
    >
      {text}
    </text>
  </svg>
);

const ICONS = {
  bat: (
    <svg {...iconProps}>
      <path d="M14.5 3.5l6 6-8.5 8.5-6-6z" />
      <path d="M6 15l-3 3 3 3 3-3" />
      <circle cx="18.5" cy="18.5" r="2.5" />
    </svg>
  ),
  trophy: (
    <svg {...iconProps}>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  ),
  flame: (
    <svg {...iconProps}>
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  ),
  bolt: (
    <svg {...iconProps}>
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  ),
  target: (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  ),
  medal: (
    <svg {...iconProps}>
      <circle cx="12" cy="14" r="6" />
      <path d="M9 9L6 3h4l2 4 2-4h4l-3 6" />
      <path d="M12 11.5v5" />
      <path d="M10.5 13l1.5-1.5" />
    </svg>
  ),
  star: (
    <svg {...iconProps}>
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  ),
  wickets: (
    <svg {...iconProps}>
      <line x1="7" y1="5" x2="7" y2="20" />
      <line x1="12" y1="5" x2="12" y2="20" />
      <line x1="17" y1="5" x2="17" y2="20" />
      <line x1="5.5" y1="5" x2="12" y2="4" />
      <line x1="12" y1="4" x2="18.5" y2="5" />
    </svg>
  ),
  ball: (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M7.5 4.5c2 4.5 2 10.5 0 15" />
      <path d="M16.5 4.5c-2 4.5-2 10.5 0 15" />
    </svg>
  ),
  diamond: (
    <svg {...iconProps}>
      <path d="M6 3h12l4 6-10 12L2 9z" />
      <path d="M2 9h20" />
      <path d="M12 3l3 6-3 12-3-12z" />
    </svg>
  ),
  shield: (
    <svg {...iconProps}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  ),
  crown: (
    <svg {...iconProps}>
      <path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4z" />
      <line x1="4" y1="21" x2="20" y2="21" />
    </svg>
  ),
  gloves: (
    <svg {...iconProps}>
      <path d="M6 13V6a2 2 0 0 1 4 0v4" />
      <path d="M10 10V5a2 2 0 0 1 4 0v5" />
      <path d="M14 10V6a2 2 0 0 1 4 0v7a6 6 0 0 1-6 6h-1a5 5 0 0 1-5-5v-1z" />
    </svg>
  ),
  chart: (
    <svg {...iconProps}>
      <line x1="18" y1="20" x2="18" y2="10" />
      <line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
    </svg>
  ),
  rocket: (
    <svg {...iconProps}>
      <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
      <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
      <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
      <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
    </svg>
  ),
  fifty: renderNumberBadge('50'),
  hundred: renderNumberBadge('100'),
  doubleHundred: renderNumberBadge('200'),
  six: renderNumberBadge('6'),
  four: renderNumberBadge('4'),
  threeW: renderNumberBadge('3W'),
  fourW: renderNumberBadge('4W'),
  fiveW: renderNumberBadge('5W')
};

const ACHIEVEMENT_ICON_MAP = {
  'half-century': 'fifty',
  'century': 'hundred',
  'double-century': 'doubleHundred',
  'most-runs-match': 'chart',
  'fastest-fifty': 'bolt',
  'fastest-century': 'rocket',
  'most-sixes': 'six',
  'most-fours': 'four',
  'highest-score': 'medal',
  'consistent-batter': 'star',
  'three-wicket-haul': 'threeW',
  'four-wicket-haul': 'fourW',
  'five-wicket-haul': 'fiveW',
  'hat-trick': 'diamond',
  'most-wickets-match': 'wickets',
  'best-bowling': 'target',
  'best-economy': 'shield',
  'best-bowling-strike': 'bolt',
  'consistent-bowler': 'crown',
  'most-catches': 'gloves',
  'most-run-outs': 'wickets',
  'most-stumpings': 'target',
  'best-fielder': 'shield',
  'multiple-catches': 'star',
  'player-of-match': 'medal',
  'player-of-series': 'crown',
  'tournament-winner': 'trophy',
  'best-tournament-batter': 'bat',
  'best-tournament-bowler': 'ball',
  'tournament-mvp': 'star',
  'top-run-scorer': 'chart',
  'top-wicket-taker': 'flame',
  'leaderboard-rank': 'trophy'
};

const CATEGORY_ICON_MAP = {
  'Batting Achievements': 'bat',
  'Bowling Achievements': 'wickets',
  'Fielding Achievements': 'gloves',
  'Match & Tournament Achievements': 'trophy'
};

export const AchievementCategoryIcon = ({ groupName }) => {
  const key = CATEGORY_ICON_MAP[groupName] || 'trophy';
  return (
    <span
      style={{
        width: 26,
        height: 26,
        borderRadius: 8,
        background: '#EAFCE8',
        color: '#15803D',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0
      }}
    >
      {ICONS[key]}
    </span>
  );
};

export const AchievementBadgeIcon = ({ achievementId, unlocked }) => {
  const key = ACHIEVEMENT_ICON_MAP[achievementId] || 'trophy';
  return (
    <span
      style={{
        width: 38,
        height: 38,
        borderRadius: 11,
        background: unlocked ? '#FFFFFF' : '#EEF2F7',
        border: `1px solid ${unlocked ? 'rgba(21, 128, 61, 0.25)' : '#E2E8F0'}`,
        color: unlocked ? '#15803D' : '#94A3B8',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0
      }}
    >
      {ICONS[key]}
    </span>
  );
};

export const AchievementTrailingIcon = ({ unlocked, isOpen }) => {
  if (!unlocked) {
    return (
      <span
        aria-hidden="true"
        style={{
          color: '#94A3B8',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      style={{
        color: '#15803D',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
        transition: 'transform 0.15s ease'
      }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </span>
  );
};
