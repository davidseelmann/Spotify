# Spotify Elo Arena

Head-to-head music ranking app hosted as a zero-backend static site on GitHub Pages. Pit songs from your playlists, Liked Songs, or Top Tracks against each other and build live chess-style **Elo rankings** across **Songs**, **Artists**, and **Albums**.

**Live site:** https://davidseelmann.github.io/Spotify/

## Built for Spotify's 2025–2026 Web API

- **Auth:** OAuth 2.0 Authorization Code with **PKCE** directly in the browser (no backend, no Client Secret).
- **Audio Previews:** Official Spotify Track Embeds (`iframe`) so every track is playable even without legacy `preview_url`.
- **Playlists & Discovery:** Uses `GET /v1/playlists/{id}/items` (with automatic `/tracks` fallback), supports `429 Retry-After` backoff, and discovers similar songs via catalog search (`limit=10`).
- **Local Persistence:** All ratings, settings, and battle logs persist automatically in browser `localStorage`, with JSON (Replace / Merge) and CSV export.

## Features & Improvements

- **Triple Elo Engine:** Independent ratings for Songs, Artists, and Albums starting at `1200`.
  - **Dynamic Provisional K-Factor** (toggleable): New tracks move faster (`K=40`) and stabilize as confidence grows (`K=28` → `K=18`).
  - **Multi-Artist Credit** (toggleable): Updates all collaborating/featured artists on a track while skipping artists shared by both songs in the battle.
  - **Self-Match Protection:** Same-artist or same-album battles never distort Artist/Album Elo.
- **4 Smart Matchmaking Modes + Cooldown:**
  - *Smart (Close Elo)*, *Discovery (Unranked First)*, *Championship (Top Elo)*, and *Random*, all avoiding back-to-back repeats.
- **Blind Mode (`B`):** Hides Elo scores, records, and win odds during battles so you vote purely with your ears.
- **Multi-Source Pools:** Load Liked Songs, Top Tracks (4 weeks / 6 months / all time), your playlists, paste any custom playlist URL, merge multiple sources (`+ Merge`), or add tracks via `+ Similar` / catalog search.
- **Table & Tier List Views (S–D):** Sort by Elo, Win %, Matches, or Peak Elo, filter by active pool or confidence, or toggle into a visual S/A/B/C/D tier board.
- **History & Insights:** Tracks total battles, #1 Song & Artist, Biggest Upset, best win streak, an 8-bucket Elo distribution chart, and recent match log.
- **Export Top Ranked to Spotify:** Create a brand-new private Spotify playlist ordered from your #1 ranked song down.
- **Interactive Demo Mode:** Explore the full arena, tier lists, and insights immediately in an isolated sandbox before connecting Spotify.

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
