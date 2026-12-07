# StreetScorer

StreetScorer is a mobile-first Progressive Web App (PWA) for scoring and managing local, street, and village cricket matches. It combines fast offline-capable ball-by-ball scoring with optional cloud sync, team rosters, tournaments, player auctions, and live spectator views.

---

## Features

### Live Cricket Scoring
- Ball-by-ball scoring keypad supporting runs (`0`, `1`, `2`, `3`, `4`, `6`), extras (`WD`, `NB`, `BY`, `LB`), and dismissals (`Bowled`, `Caught`, `LBW`, `Stumped`, `Run Out`, `Hit Wicket`, `Obstructing`).
- Automatic over tracking, strike rotation, Free Hit prompts on no-balls, fielder/thrower attribution, and live partnership & win-probability projection.
- Recent Balls strip grouped by completed 6-ball overs (excluding wides and no-balls from legal delivery counts).
- Dedicated secondary actions for **Undo**, **Swap** batters, and **Abandon** match, with automatic 1st-innings completion and 2nd-innings target/required-run-rate tracking.

### Quick Match & Guest Mode
- Start scoring immediately via **Continue as Guest (Quick Match)** without creating an account.
- Inline team and player entry during Quick Match setup, stored locally in IndexedDB (`StreetScorerDB`) and persisted across app restarts.
- Guests can access Home, Quick Match, live scoring, local match history, completed match summaries, and scorecards.
- Account-dependent features (Tournaments, Team Management, Grounds Management, Player Profiles & Stats, Leaderboards, Achievements, Auction, and Cloud Sync) prompt for sign-in via a centralized **Sign In Required** dialog.
- Guest data is never synced to Firestore and remains isolated from authenticated user storage.

### Account-Based Functionality & Cloud Sync
- **Firebase Authentication** with Email/Password and Google Sign-In, plus optional Phone Auth modal support.
- Per-user local storage isolation (`StreetScorerDB_${uid}`) with background Firestore synchronization (`syncQueue` & `syncService`) and manual sync in Settings.
- Non-destructive **Migration Prompt** on sign-in lets users explicitly link existing guest records to their account without automatically overwriting or deleting local guest data.
- Unique username claiming (`publicPlayers`) and authenticated player lookup by phone number via a Firebase Cloud Function (`lookupRegisteredPlayerByPhone`).

### Team & Player Management
- Create and manage teams with custom colors, logos, and rosters.
- Add registered players by phone/username or manual entries, and share secure team invite links (`?join=<teamId>&token=<token>`) so players can join directly.
- View player profiles with career batting/bowling stats, recent form, MVP calculations, achievements, city leaderboards, and a local grounds/venues directory.

### Match History, Summaries & Scorecards
- Browse **Live**, **Upcoming**, and **Past** matches, or filter by your own participated matches.
- View full batting/bowling scorecards, match summaries, downloadable PDF scorecards (`html2pdf.js`), and shareable match links.

### Tournaments & Live Viewer
- Create and manage **League**, **Knockout**, and **Groups + Knockout** tournaments with customizable overs, ball type, ground/location, and banners.
- Organizer-only tournament controls for adding teams, auto-generating or manually scheduling fixtures, resolving ties, and advancing to knockouts/finals.
- Public **Live Viewer** mode (`/v/:tournamentId`) for spectators to follow tournament tables, brackets, match scorecards, and stats.

### Player Auction
- Run local player auctions with configurable purse/squad rules, live incremental bidding with undo, unsold player re-auctioning, and post-auction squad results.

### Scheduled Matches & Notifications
- Schedule matches ahead of time from Match Setup or Tournament fixtures.
- Upcoming match notifications for linked players and pre-match **Playing XI** & **Toss** selection directly before starting a scheduled match.

---

## Tech Stack

- **Frontend:** React 19, Vite 7, CSS3 (`src/index.css` + component/page stylesheets)
- **PWA:** `vite-plugin-pwa` (auto-updating service worker & web app manifest)
- **Local Storage:** IndexedDB via `idb` (scoped `StreetScorerDB`, `StreetScorerDB_${uid}`, plus public read caches)
- **Backend & Cloud:** Firebase (`firebase/auth`, `firebase/firestore`, `firebase/storage`, `firebase/analytics`, `firebase/functions`)
- **Cloud Functions:** Node.js 20, `firebase-admin` v13, `firebase-functions` v6 (`functions/index.js`)
- **Utilities:** `html2pdf.js` for scorecard PDF export
- **Linting:** ESLint 9 (`@eslint/js`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`)

---

## Project Structure

```text
├── firebase.json              # Firebase Hosting (dist/) & Functions (functions/) config
├── firestore.rules            # Firestore security rules (users, players, teams, matches, tournaments, grounds)
├── package.json               # App dependencies and npm scripts
├── vite.config.js             # Vite + VitePWA configuration
├── functions/
│   ├── index.js               # Cloud Function: lookupRegisteredPlayerByPhone
│   └── package.json           # Functions dependencies (Node 20)
└── src/
    ├── App.jsx                # Root shell, auth/guest scope, routing, search & notifications
    ├── firebase.js            # Firebase app initialization (Auth, Firestore, Storage, Functions)
    ├── main.jsx               # Entry point wrapped with ToastProvider
    ├── components/            # Shared UI (Common, Feedback, SideMenu, MigrationPrompt, Auction, Tournament, viewer)
    ├── hooks/                 # useScoreboard, usePlayers
    ├── pages/                 # Scoring, MatchSetup, History, Summary, Scorecard, Teams, Tournaments, etc.
    └── utils/                 # db (IndexedDB), syncService, syncQueue, authService, playerDirectory, tournamentUtils, etc.
```

---

## Getting Started

### Prerequisites
- Node.js 18+ (Node 20 recommended to match `functions/package.json`)
- npm
- A Firebase project configured in `src/firebase.js` (with Authentication, Firestore, and Storage enabled)

### Installation

```bash
npm install
```

If you plan to run or deploy Firebase Cloud Functions locally:

```bash
cd functions
npm install
cd ..
```

### Environment Variables

Create a `.env` file in the project root (kept untracked/private) for optional public sharing URLs:

```env
VITE_PUBLIC_URL=https://your-deployed-domain.example
```

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Build the production bundle and PWA assets into `dist/` |
| `npm run preview` | Preview the production `dist/` build locally |
| `npm run lint` | Run ESLint across the frontend source (`functions/` is ignored) |
| `npm run deploy` | Build and run `npx firebase deploy` |

---

## Data & Security Architecture

- **Guest Isolation:** Guest Mode writes exclusively to `StreetScorerDB` (`ownerUid: null`). `syncService` and `syncQueue` skip all Firestore operations when no user is signed in.
- **Authenticated Isolation:** Signing in switches IndexedDB to `StreetScorerDB_${uid}` and merges user-owned Firestore data.
- **Firestore Rules:** Defined in `firestore.rules` to enforce owner-only writes on `players`, `teams`, `matches`, `tournaments`, and `grounds`, while supporting public read access for shared tournaments, matches, and public player directories.

---

## Deployment

- **Firebase Hosting:** Serves the `dist/` directory with SPA rewrites (`**` → `/index.html`) configured in `firebase.json`:
  ```bash
  npm run build
  npx firebase deploy --only hosting
  ```
- **Firebase Functions:** Configured in `firebase.json` (`"source": "functions"`). Deploying functions requires `functions/node_modules` installed and a Firebase project on the Blaze plan:
  ```bash
  npx firebase deploy --only functions
  ```
