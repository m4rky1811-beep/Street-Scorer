import React, { useMemo, useState } from 'react';

const MCC_LAWS_URL = 'https://www.lords.org/mcc/the-laws-of-cricket';
const ICC_CONDITIONS_URL = 'https://www.icc-cricket.com/about/cricket/rules-and-regulations/playing-conditions';

const SOURCE_LABELS = {
  mcc: 'MCC Law',
  icc: 'ICC Condition',
  local: 'Organizer / Local Rule',
};

const RULES_SECTIONS = [
  {
    id: 'official-laws',
    title: 'Official Cricket Laws',
    source: 'mcc',
    reference: 'MCC Laws 1–3 & Preamble',
    summary: 'Foundational code governing players, umpires, scorers, and the Spirit of Cricket.',
    rules: [
      {
        heading: 'Teams, Umpires & Scorers (Laws 1–3)',
        source: 'mcc',
        text: 'Official cricket is played between two sides of 11 players each (unless agreed otherwise in local competitions). Umpires are the sole judges of fair and unfair play, and scorers record all runs, wickets, extras, and overs strictly according to the umpires’ signals.',
      },
      {
        heading: 'How MCC Laws, ICC Conditions & Local Rules Differ',
        source: 'icc',
        text: 'The Marylebone Cricket Club (MCC) writes the universal Laws of Cricket. The International Cricket Council (ICC) publishes Playing Conditions that adapt those Laws for Tests, ODIs, and T20Is (such as Powerplays, Free Hits, and DRS). Organizers may adopt local variations only when announced before the toss.',
      },
    ],
    example: 'An umpire signals a Wide with arms stretched horizontally. Even if players appeal for a run or catch, the scorer enters +1 Wide first, keeps the ball count unchanged, and updates only when the umpire signals any further change.',
  },
  {
    id: 'batting-scoring',
    title: 'Batting and Scoring Rules',
    source: 'mcc',
    reference: 'MCC Laws 18 & 19',
    summary: 'Running between the wickets, short runs, boundaries (4s & 6s), and overthrows.',
    rules: [
      {
        heading: 'Scoring Runs & Short Runs (Law 18)',
        source: 'mcc',
        text: 'A run is scored each time the batters cross and ground their bat or person behind the opposite popping crease while the ball is in play. If a batter turns back without grounding behind the crease, the umpire calls a Short Run and that run is disallowed.',
      },
      {
        heading: 'Boundaries & Overthrows (Law 19)',
        source: 'mcc',
        text: 'A ball hitting the ground inside the field before touching or crossing the boundary scores 4 runs. A ball clearing the boundary on the full (without touching the ground or fielders touching the boundary) scores 6 runs. For overthrows, completed runs plus boundary runs (if crossed) are all credited together.',
      },
      {
        heading: 'Batter Ends After a Catch (Law 18.11)',
        source: 'mcc',
        text: 'When a batter is out Caught, the incoming batter always takes strike at the striker’s end (unless it is the last ball of the over, in which case ends swap for the new over), regardless of whether the batters crossed before the catch.',
      },
    ],
    example: 'The batters complete 1 run off the bat, a fielder throws wildly past the stumps, and the ball crosses the boundary rope for 4 -> Scorer awards 5 runs (1 run completed + 4 boundary) to the batter.',
  },
  {
    id: 'extras',
    title: 'Extras: Wides, No-balls, Byes, Leg-byes and Penalty Runs',
    source: 'mcc',
    reference: 'MCC Laws 21–24, 28, 41 & ICC',
    summary: 'Extra runs credited to the team total and how each extra affects ball counts and bowler stats.',
    rules: [
      {
        heading: 'Wide Ball (Law 22 & ICC White-Ball Guidelines)',
        source: 'icc',
        text: 'Called when a delivery passes too wide of the striker to be hit with a normal cricket shot (strict off-side/leg-side lines apply in ICC ODI/T20I cricket). Awards +1 Wide plus any runs completed or boundary crossed. Does not count as one of the 6 legal balls or as a ball faced; charged to the bowler.',
      },
      {
        heading: 'No-ball & Free Hit (Law 21 & ICC Conditions)',
        source: 'icc',
        text: 'Called for overstepping the front-foot crease, illegal back-foot crease contact, dangerous waist-high full tosses (Law 41.7), or fielding restriction breaches. Awards +1 No-ball plus bat runs (to batter) or Byes/Leg-byes (if missed). Does not count as one of the 6 balls in the over. In ICC white-ball formats, the next legal ball is a Free Hit (out only by Run Out, Hit the Ball Twice, or Obstructing the Field).',
      },
      {
        heading: 'Byes & Leg-byes (Law 23)',
        source: 'mcc',
        text: 'Legal deliveries counted toward the over. Byes are scored when the ball misses both bat and batter’s body. Leg-byes are awarded when the ball hits the batter’s body/pads while genuinely attempting a shot or taking evasive action (not scored if no shot was offered). Neither is charged to the bowler’s runs conceded.',
      },
      {
        heading: 'Penalty Runs (Laws 28.3 & 41)',
        source: 'mcc',
        text: 'Umpires award 5 Penalty Runs for infractions such as the ball striking an unattended fielding helmet on the ground, unfair play, ball tampering, or deliberate distraction. Does not consume a legal ball.',
      },
    ],
    example: 'Bowler delivers a front-foot No-ball and batters run 2 without touching the bat -> Scorer records NB + 2 Byes = +3 team runs (1 NB + 2 B), 0 runs to the batter, 0 legal balls added to the over, and marks the next delivery as a Free Hit.',
  },
  {
    id: 'overs-bowling',
    title: 'Overs and Bowling Rules',
    source: 'mcc',
    reference: 'MCC Law 17 & ICC Conditions',
    summary: 'Over length, consecutive-over bans, dead ball rules, and format bowler quotas.',
    rules: [
      {
        heading: '6 Fair Balls & Consecutive Overs (Law 17)',
        source: 'mcc',
        text: 'An over consists of 6 fair deliveries bowled from alternating ends. Wides and No-balls add extra deliveries to the over. No bowler may bowl two consecutive overs in the same innings.',
      },
      {
        heading: 'Limited-Overs Bowler Quotas (ICC Playing Conditions)',
        source: 'icc',
        text: 'In standard ICC limited-overs cricket, each bowler may bowl at most 20% of the innings overs: max 4 overs in a 20-over T20I innings and max 10 overs in a 50-over ODI innings. In rain-shortened matches, quotas scale proportionally.',
      },
      {
        heading: 'Dead Ball (Law 20)',
        source: 'mcc',
        text: 'The ball becomes dead once finally settled in the wicketkeeper’s or bowler’s hands, on a boundary, when a batter is dismissed, or when called Dead Ball by the umpire. No runs or dismissals can occur while dead.',
      },
    ],
    example: 'An over sequence reads 1 · 0 · WD · 4 · 0 · NB · 6 · 2 -> 6 legal balls plus 2 extra balls = 8 deliveries bowled, 15 runs conceded in the over, and a different bowler must bowl the next over.',
  },
  {
    id: 'wickets-dismissals',
    title: 'Wickets and Dismissal Types',
    source: 'mcc',
    reference: 'MCC Laws 32–40 & Law 25',
    summary: 'All primary modes of dismissal, bowler credit, and Retired Hurt vs Retired Out.',
    rules: [
      {
        heading: 'Bowler-Credited Wickets (Laws 32, 33, 35, 36, 39)',
        source: 'mcc',
        text: 'Bowled (Law 32), Caught (Law 33), Hit Wicket (Law 35), LBW — Leg Before Wicket (Law 36), and Stumped (Law 39). Note: Stumped cannot occur off a No-ball, whereas Caught/Bowled/LBW/Hit Wicket cannot occur off a No-ball or Free Hit.',
      },
      {
        heading: 'Non-Bowler Team Wickets (Laws 34, 37, 38, 40)',
        source: 'mcc',
        text: 'Run Out (Law 38), Obstructing the Field (Law 37), Hit the Ball Twice (Law 34), and Timed Out (Law 40: incoming batter not ready within 3 minutes under MCC Law / 2 min T20I). These count in the team wicket total, not the bowler’s wicket column.',
      },
      {
        heading: 'Retired Hurt vs Retired Out (Law 25.4)',
        source: 'mcc',
        text: 'A batter retiring due to injury or illness is Retired Hurt (Not Out and may resume later with umpire approval). Retiring for any other reason without consent is Retired Out (counts as a dismissal, not credited to the bowler).',
      },
    ],
    example: 'On a Free Hit delivery, the batter hits the ball straight to mid-off and sets off for a run; mid-off hits the stumps cleanly -> Scorer records Wicket (Run Out), +0 runs, and does NOT credit the wicket to the bowler.',
  },
  {
    id: 'fielding-boundaries',
    title: 'Fielding and Boundary Rules',
    source: 'mcc',
    reference: 'MCC Laws 19, 28 & ICC Conditions',
    summary: 'Boundary contact, airborne saves, leg-side caps, and Powerplay circles.',
    rules: [
      {
        heading: 'Boundary Contact & Airborne Saves (Law 19.5)',
        source: 'mcc',
        text: 'If a fielder touches the boundary rope or grounded cushion while touching the ball, a boundary is scored. To save a boundary mid-air, the fielder must take off from inside the boundary and cannot touch the ground outside before releasing or cleanly completing the save/catch inside.',
      },
      {
        heading: 'Leg-Side Restriction (Law 28.4)',
        source: 'mcc',
        text: 'At the instant of delivery, there may be no more than 2 fielders behind the popping crease on the leg side. In ICC limited-overs cricket, no more than 5 fielders may field on the leg side in total. Breaches are called No-balls.',
      },
      {
        heading: 'Powerplay Circle Restrictions (ICC Playing Conditions)',
        source: 'icc',
        text: 'In T20I, Overs 1–6 allow max 2 fielders outside the 30-yard circle, and Overs 7–20 allow max 5 outside. In ODI, Overs 1–10 allow max 2 outside, Overs 11–40 max 4 outside, and Overs 41–50 max 5 outside. A violation triggers a No-ball.',
      },
    ],
    example: 'During Over 3 of a T20 Powerplay, 3 fielders stand outside the 30-yard circle as the bowler releases the ball -> Umpire calls No-ball -> Scorer enters +1 NB and alerts the next ball as a Free Hit.',
  },
  {
    id: 'match-formats',
    title: 'Match Formats: T10, T20, ODI, Test and Custom',
    source: 'icc',
    reference: 'ICC Conditions & Organizer Setup',
    summary: 'Overs limits, innings structure, and bowler restrictions across official and custom formats.',
    rules: [
      {
        heading: 'Test Matches (MCC Laws + ICC Test Conditions)',
        source: 'icc',
        text: '5-day multi-innings format with 2 innings per side, unlimited overs per innings (typically 90 overs/day scheduled), red ball (or pink for day/night), and follow-on rules (200-run lead in a 5-day match under Law 14).',
      },
      {
        heading: 'ODI — One Day International (50 Overs)',
        source: 'icc',
        text: 'One innings of 50 overs per team, white ball, max 10 overs per bowler, 3 Powerplay phases, Free Hits on all No-balls, and DLS target revisions in rain-interrupted matches.',
      },
      {
        heading: 'T20 / T20I — Twenty20 (20 Overs)',
        source: 'icc',
        text: 'One innings of 20 overs per team, white ball, max 4 overs per bowler, 6-over initial Powerplay, Free Hits on No-balls, and Super Over tie-breakers.',
      },
      {
        heading: 'T10 & Custom Formats (Organizer-Defined)',
        source: 'local',
        text: 'T10 (10 overs/side, typically max 2 overs/bowler) and Custom StreetScorer matches (e.g. 4, 5, 6, 8, or 15 overs, tennis or leather ball) are governed by tournament organizer rules agreed before the match.',
      },
    ],
    example: 'In a Custom 8-over StreetScorer match where the organizer sets max 2 overs per bowler, Bowler A bowls overs 1 and 3 (`2.0 overs` complete) and cannot bowl again in that innings.',
  },
  {
    id: 'results-tiebreakers',
    title: 'Match Results and Tie-breakers',
    source: 'mcc',
    reference: 'MCC Law 16 & ICC Super Over',
    summary: 'Wins by runs or wickets, Ties, Draws, Abandoned matches, and Super Overs.',
    rules: [
      {
        heading: 'Win by Runs or Wickets & Tie (Law 16)',
        source: 'mcc',
        text: 'The side batting first wins by runs if its total exceeds the opponent’s completed innings total. The chasing side wins by remaining wickets if it passes the target before losing all wickets or overs. Equal completed totals result in a Tie.',
      },
      {
        heading: 'Super Over Tie-Breaker (ICC Playing Conditions)',
        source: 'icc',
        text: 'If a T20I or ODI ends in a Tie, each team bats a 1-over (6-ball, 2-wicket) Super Over. The team batting second in the main match bats first in the Super Over. Super Over runs do not count toward regular match or career player totals.',
      },
      {
        heading: 'Draw vs No Result / Abandoned',
        source: 'mcc',
        text: 'A Draw occurs in multi-day cricket when scheduled time expires before a win or tie. A No Result (Abandoned) occurs in limited-overs cricket if weather or conditions prevent minimum required overs for a result.',
      },
    ],
    example: 'Team A scores 142/6 in 20 overs. Team B finishes on 142/8 in 20.0 overs -> Official match result is a Tie; if tournament regulations require a winner, the organizer runs a Super Over.',
  },
  {
    id: 'points-nrr',
    title: 'Tournament Points and Net Run Rate',
    source: 'icc',
    reference: 'ICC Tournament Playing Conditions',
    summary: 'Standings points allocation and the official ICC Net Run Rate (NRR) formula.',
    rules: [
      {
        heading: 'Standard Tournament Points Table',
        source: 'icc',
        text: 'Common limited-overs points structures award 2 points for a Win, 1 point each for a Tie (when no Super Over applies) or No Result, and 0 points for a Loss, unless the tournament organizer specifies another table.',
      },
      {
        heading: 'Net Run Rate (NRR) Formula',
        source: 'icc',
        text: 'NRR = (Total Runs Scored / Total Overs Faced) minus (Total Runs Conceded / Total Overs Bowled) across completed matches. Partial overs convert out of 6 balls (e.g., 15.2 overs = 15 + 2/6 = 15.333 overs).',
      },
      {
        heading: 'All-Out Overs Rule in NRR (Crucial ICC Rule)',
        source: 'icc',
        text: 'If a team is bowled out before completing its full quota of overs, NRR uses the FULL scheduled quota (e.g., 20 overs, not 16.4) as overs faced by that bowled-out team, so bowling a side out cheaply improves the bowling team’s NRR.',
      },
    ],
    example: 'In a 10-over match, Team A scores 100/4 in 10.0 overs (10.00 RPO) and bowls Team B all out for 60 in 7.3 overs. Because Team B was bowled out, Team B’s overs count as 10.0 (60 / 10.0 = 6.00 RPO) -> Team A NRR = 10.00 - 6.00 = +4.000.',
  },
  {
    id: 'local-street-box',
    title: 'Local Street Cricket and Box Cricket Rules',
    source: 'local',
    reference: 'Organizer / House Rules Only',
    summary: 'Common informal variations — never official MCC/ICC laws unless both teams agree before play.',
    rules: [
      {
        heading: 'Important Distinction: Not Universal Laws',
        source: 'local',
        text: 'Street, gully, turf, and box cricket house rules are organizer-defined only. They are not part of the MCC Laws of Cricket or ICC Playing Conditions and should be confirmed by both captains before the toss.',
      },
      {
        heading: 'One-Hand One-Bounce Catch & Last Man Stands',
        source: 'local',
        text: 'Some casual street games allow one-hand catches after a single bounce or let the last remaining batter continue batting alone after losing 9 (or N-1) wickets.',
      },
      {
        heading: 'Box / Turf Net & Wall Scoring Zones',
        source: 'local',
        text: 'Indoor/turf box venues commonly assign 1, 2, or 4 runs for hitting marked side or back walls, and may rule hitting the roof net or clearing the arena net directly as Out or a Dead Ball depending on venue posters.',
      },
    ],
    example: 'In a box-cricket tournament where hitting the back net on the full scores 6 and a direct bounce off a side net caught one-handed is Out per organizer sheet, the scorer records those outcomes as agreed for that venue only.',
  },
];

const FILTER_OPTIONS = [
  { id: 'all', label: 'All Rules' },
  { id: 'mcc', label: 'MCC Laws' },
  { id: 'icc', label: 'ICC Conditions' },
  { id: 'local', label: 'Local / Organizer' },
];

export const CricketRulesModal = ({ onClose, onBack }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState(() => new Set(['official-laws', 'extras']));
  const [linkStatus, setLinkStatus] = useState(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    return RULES_SECTIONS.map((section) => {
      const matchingRules = section.rules.filter((rule) => {
        const matchesFilter = sourceFilter === 'all' || rule.source === sourceFilter;
        if (!matchesFilter) return false;
        if (!normalizedQuery) return true;
        return (
          rule.heading.toLowerCase().includes(normalizedQuery) ||
          rule.text.toLowerCase().includes(normalizedQuery)
        );
      });

      const sectionTextMatches =
        !normalizedQuery ||
        section.title.toLowerCase().includes(normalizedQuery) ||
        section.reference.toLowerCase().includes(normalizedQuery) ||
        section.summary.toLowerCase().includes(normalizedQuery) ||
        section.example.toLowerCase().includes(normalizedQuery);

      const hasVisibleSource =
        sourceFilter === 'all' ||
        section.source === sourceFilter ||
        matchingRules.length > 0;

      if (!hasVisibleSource) return null;
      if (normalizedQuery && !sectionTextMatches && matchingRules.length === 0) return null;

      return {
        ...section,
        visibleRules:
          sourceFilter === 'all' && !normalizedQuery
            ? section.rules
            : matchingRules.length > 0
              ? matchingRules
              : section.rules.filter((rule) => sourceFilter === 'all' || rule.source === sourceFilter),
      };
    }).filter(Boolean);
  }, [normalizedQuery, sourceFilter]);

  const toggleSection = (id) => {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allVisibleExpanded =
    filteredSections.length > 0 &&
    filteredSections.every((section) => expandedIds.has(section.id));

  const toggleExpandAll = () => {
    if (allVisibleExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(filteredSections.map((section) => section.id)));
    }
  };

  const handleOpenExternalSource = (url, label) => {
    try {
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        setLinkStatus(`Pop-up blocked when opening ${label}. Visit: ${url}`);
      } else {
        setLinkStatus(null);
      }
    } catch {
      setLinkStatus(`Could not open ${label} automatically. Visit: ${url}`);
    }
  };

  return (
    <div className="side-modal-overlay" onClick={onClose}>
      <div
        className="side-modal-card rules-modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cricket-rules-title"
      >
        <div className="side-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            {onBack && (
              <button
                type="button"
                className="about-back-btn"
                onClick={onBack}
                aria-label="Back to About StreetScorer"
              >
                ←
              </button>
            )}
            <h3 id="cricket-rules-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Cricket Rules &amp; Laws
            </h3>
          </div>
          <button type="button" className="side-modal-close" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>

        <div className="side-modal-body">
          <div className="rules-search-panel">
            <div className="rules-search-input-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="search"
                aria-label="Search cricket rules and laws"
                placeholder="Search laws, free hit, wide, LBW, NRR, box cricket..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rules-search-input"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="rules-clear-btn"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            <div className="rules-filter-row" role="group" aria-label="Filter by rule source">
              {FILTER_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`rules-filter-chip ${sourceFilter === option.id ? 'active' : ''}`}
                  onClick={() => setSourceFilter(option.id)}
                  aria-pressed={sourceFilter === option.id}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="rules-toolbar-meta">
              <span>
                Showing {filteredSections.length} of {RULES_SECTIONS.length} sections
              </span>
              {filteredSections.length > 0 && (
                <button type="button" className="rules-expand-btn" onClick={toggleExpandAll}>
                  {allVisibleExpanded ? 'Collapse All' : 'Expand All'}
                </button>
              )}
            </div>
          </div>

          <div className="rules-legend">
            <span className="rules-source-badge mcc">MCC Law</span>
            <span>Universal Laws</span>
            <span className="rules-source-badge icc">ICC Condition</span>
            <span>International Format</span>
            <span className="rules-source-badge local">Organizer / Local Rule</span>
            <span>House Variation</span>
          </div>

          {filteredSections.length === 0 ? (
            <div className="about-panel" style={{ textAlign: 'center' }}>
              <h4>No matching cricket rules found</h4>
              <p>Try a different keyword (e.g. &ldquo;wide&rdquo;, &ldquo;super over&rdquo;, &ldquo;LBW&rdquo;) or reset filters.</p>
              <div className="about-action-row" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="about-action-btn secondary"
                  onClick={() => {
                    setSearchQuery('');
                    setSourceFilter('all');
                  }}
                >
                  Reset Search &amp; Filters
                </button>
              </div>
            </div>
          ) : (
            <div className="rules-accordion-list">
              {filteredSections.map((section) => {
                const isExpanded = Boolean(normalizedQuery) || expandedIds.has(section.id);
                const panelId = `rules-panel-${section.id}`;
                return (
                  <article key={section.id} className="rules-card">
                    <button
                      type="button"
                      className="rules-card-header"
                      aria-expanded={isExpanded}
                      aria-controls={panelId}
                      onClick={() => toggleSection(section.id)}
                    >
                      <div className="rules-card-title-wrap">
                        <div className="rules-card-badges">
                          <span className={`rules-source-badge ${section.source}`}>
                            {SOURCE_LABELS[section.source]}
                          </span>
                          <span className="rules-ref-tag">{section.reference}</span>
                        </div>
                        <h4 className="rules-card-title">{section.title}</h4>
                        <p className="rules-card-summary">{section.summary}</p>
                      </div>
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className={`rules-chevron ${isExpanded ? 'expanded' : ''}`}
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>

                    {isExpanded && (
                      <div id={panelId} className="rules-card-body">
                        {section.visibleRules.map((rule) => (
                          <div key={rule.heading} className="rules-item">
                            <div className="rules-item-head">
                              <span className={`rules-source-badge ${rule.source}`}>
                                {SOURCE_LABELS[rule.source]}
                              </span>
                              <h5>{rule.heading}</h5>
                            </div>
                            <p>{rule.text}</p>
                          </div>
                        ))}

                        <div className="rules-example-box">
                          <div className="rules-example-label">Practical Scorer Example</div>
                          <p>{section.example}</p>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <div className="about-panel">
            <h4>Official Reference Sources</h4>
            <p>
              Always consult the governing bodies&apos; published rules for formal disputes or certified league play:
            </p>
            <div className="rules-sources-list">
              <a
                href={MCC_LAWS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="rules-source-link"
                onClick={(e) => {
                  e.preventDefault();
                  handleOpenExternalSource(MCC_LAWS_URL, 'MCC Laws of Cricket');
                }}
              >
                <div>
                  <div className="rules-source-link-title">MCC Laws of Cricket (Official)</div>
                  <div className="rules-source-link-url">lords.org/mcc/the-laws-of-cricket</div>
                </div>
                <span aria-hidden="true">↗</span>
              </a>

              <a
                href={ICC_CONDITIONS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="rules-source-link"
                onClick={(e) => {
                  e.preventDefault();
                  handleOpenExternalSource(ICC_CONDITIONS_URL, 'ICC Playing Conditions');
                }}
              >
                <div>
                  <div className="rules-source-link-title">ICC Playing Conditions (Official)</div>
                  <div className="rules-source-link-url">icc-cricket.com/.../playing-conditions</div>
                </div>
                <span aria-hidden="true">↗</span>
              </a>
            </div>
            {linkStatus && (
              <div role="status" className="about-feedback-status error">
                {linkStatus}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
