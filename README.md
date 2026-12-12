# Spotify Elo Arena

Head-to-head music ranking app hosted as a zero-backend static site on GitHub Pages. Pit songs from your playlists, Liked Songs, or Top Tracks against each other and build live chess-style **Elo rankings** across **Songs**, **Artists**, and **Albums**.

**Live site:** https://davidseelmann.github.io/Spotify/

## Built for Spotify's 2025–2026 Web API

- **Auth:** OAuth 2.0 Authorization Code with **PKCE** directly in the browser (no backend, no Client Secret).
- **Audio Previews:** Official Spotify Track Embeds (`iframe`) so every track is playable even without legacy `preview_url`.
- **Playlists & Discovery:** Uses `GET /v1/playlists/{id}/items` (with automatic `/tracks` fallback), supports `429 Retry-After` backoff, and discovers similar songs via catalog search (`limit=10`).
- **Local Persistence:** All ratings, settings, and battle logs persist automatically in browser `localStorage`, with JSON (Replace / Merge) and CSV export.

## Features & Improvements

- **Global Minimum-Surprise Elo (Order-Independent):**
  - Stores **all matchup history** permanently and solves ratings globally (regularized Bradley-Terry MLE) so **when** a matchup happened never skews ratings—ratings always converge to the best fit with the lowest cross-entropy surprise. *(Classic Sequential Chess Elo is also available in `Data`.)*
  - **Artist Elo:** Average of each artist's **Top 10 rated songs** (artists qualify once they have **at least 5 rated songs**).
  - **Album Elo:** Independent rating across albums (albums qualify once they have **at least 3 rated songs**).
- **Mobile One-Finger UX:** Fixed 4-tab bottom thumb bar (**Battle · Rank · Stats · Data**), collapsible pool options, compact `80px` Spotify Track Embeds, and zero horizontal overflow.
- **All History (As Far Back):** Combines your All-Time, 6-Month, and 4-Week Top Tracks, Recently Played (last 50), and up to 1,000 Liked Songs into one deduplicated pool.
- **Permanent Song & Artist Blocklist:** Hide any song or artist forever from battles, rankings, and exports (with one-tap Unblock in `Data`).
- **4 Smart Matchmaking Modes + Blind Mode (`B`):** *Smart (Close Elo)*, *Discovery (Unranked First)*, *Championship (Top Elo)*, and *Random*, avoiding repeats. Toggle **Blind Mode** to hide ratings during votes.
- **Table & S–D Tier Lists, Stats & Playlist Export:** View sortable tables or visual S–D tier boards, track surprise bits / explained accuracy / biggest upsets, back up as JSON/CSV, or export Top Ranked songs to a private Spotify playlist.
- **Interactive Demo Mode:** Test the full arena, tier lists, blocklist, and stats immediately before connecting Spotify.

## Setup (Connecting Your Spotify Account)

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and click **Create App**.
2. Under **Redirect URIs**, add your exact GitHub Pages URL (case-sensitive, including the trailing slash):
   ```text
   https://davidseelmann.github.io/Spotify/
   ```
   *(For local testing, Spotify requires `http://127.0.0.1:PORT/` — `localhost` is rejected.)*
3. Under **Which API/SDKs are you planning to use?**, check **Web API**, then save.
4. Copy your **Client ID** from the app's Settings page.
5. Visit **https://davidseelmann.github.io/Spotify/**, paste your Client ID, and click **Connect with Spotify**.

## Keyboard Shortcuts (Battle Tab)

| Key | Action |
| --- | --- |
| `←` or `A` | Pick left song |
| `→` or `D` | Pick right song |
| `T` | Tie |
| `S` | Skip matchup |
| `Z` | Undo last battle |
| `B` | Toggle Blind Mode |

## Local Development

No build step or dependencies required:

```bash
python3 -m http.server 8080 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8080/` in your browser.
