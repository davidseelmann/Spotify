/* =========================================================
   Spotify Elo Arena — Core Application Logic
   Zero-backend static app for GitHub Pages (2025–2026 API)
   ========================================================= */

(() => {
  "use strict";

  // =========================================================
  // CONFIGURATION & CONSTANTS
  // =========================================================
  // Optional: hardcode your Spotify App Client ID here to skip pasting it.
  const DEFAULT_CLIENT_ID = "";
  const REDIRECT_URI = window.location.origin + window.location.pathname;
  const BASE_SCOPES = [
    "playlist-read-private",
    "playlist-read-collaborative",
    "user-library-read",
    "user-top-read",
    "user-read-recently-played",
    "user-follow-read"
  ];
  const WRITE_SCOPE = "playlist-modify-private";

  const LS_STATE_REAL = "spotify_elo_arena_state_v1";
  const LS_STATE_DEMO = "spotify_elo_arena_demo_v1";
  const LS_AUTH = "spotify_elo_arena_auth_v1";

  const INITIAL_ELO = 1200;
  const ELO_SCALE = Math.LN10 / 400; // ~0.0057565 (natural log-odds per Elo point)
  const PRIOR_LAMBDA = 1.0;          // Weak Gaussian prior centered at 1200 (sigma ~ 174 Elo)
  const MIN_K_FACTOR = 10;           // Hard K >= 10 floor across songs, albums, and artists
  const FULL_WEIGHT_WINDOW = 28;     // Full-weight recent battles per entity before tail decay
  const TAIL_DECAY = 0.94;           // Caps effective Fisher info <= 11.92 -> K_eff >= 14.2 >= 10
  const ARTIST_TOP_N = 10;           // Artist Elo = average of their top 10 rated songs
  const MIN_ARTIST_RATED_SONGS = 5;  // Minimum rated songs for an artist to qualify
  const MIN_ALBUM_RATED_SONGS = 3;   // Minimum rated songs for an album to qualify
  const MAX_DELTA_CACHE = 150;       // Keep verbose delta objects only on newest entries; keep all matchups forever
  const MAX_UNDO = 20;
  const MAX_TRACKS_PER_LOAD = 500;
  const MAX_HISTORY_LIKED_TRACKS = 1000;

  // =========================================================
  // DEMO LIBRARY & WEB AUDIO PREVIEW SYNTH
  // =========================================================
  const DEMO_POOLS = {
    __demo_all_history__: "All History (25 tracks)",
    __demo_saved_albums__: "Saved Albums (11 tracks)",
    __demo_all__: "All Demo Classics (20 tracks)",
    __demo_electronic__: "Electronic & Synthwave (8 tracks)",
    __demo_indie__: "Indie, Rock & Soul (12 tracks)"
  };

  const DEMO_TRACKS = [
    { id: "demo_01", name: "Midnight City", artists: [{ id: "da_m83", name: "M83" }], album: { id: "dal_hurry", name: "Hurry Up, We're Dreaming" }, pool: "electronic", color: "#2d5a7b", vibe: "Synth-pop · 105 BPM", notes: [261.6, 329.6, 392.0, 493.9] },
    { id: "demo_02", name: "Instant Crush", artists: [{ id: "da_dp", name: "Daft Punk" }, { id: "da_jc", name: "Julian Casablancas" }], album: { id: "dal_ram", name: "Random Access Memories" }, pool: "electronic", color: "#8c6d3f", vibe: "Electro-rock · 110 BPM", notes: [293.7, 349.2, 440.0, 523.3] },
    { id: "demo_03", name: "Get Lucky", artists: [{ id: "da_dp", name: "Daft Punk" }, { id: "da_pw", name: "Pharrell Williams" }], album: { id: "dal_ram", name: "Random Access Memories" }, pool: "electronic", color: "#8c6d3f", vibe: "Disco funk · 116 BPM", notes: [246.9, 293.7, 370.0, 493.9] },
    { id: "demo_04", name: "Digital Love", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, pool: "electronic", color: "#3d6b5e", vibe: "French house · 125 BPM", notes: [220.0, 277.2, 329.6, 440.0] },
    { id: "demo_05", name: "Nightcall", artists: [{ id: "da_kav", name: "Kavinsky" }], album: { id: "dal_outrun", name: "OutRun" }, pool: "electronic", color: "#7a2e3a", vibe: "Outrun synth · 91 BPM", notes: [220.0, 261.6, 329.6, 392.0] },
    { id: "demo_06", name: "Shelter", artists: [{ id: "da_pr", name: "Porter Robinson" }, { id: "da_mad", name: "Madeon" }], album: { id: "dal_shelter", name: "Shelter (Single)" }, pool: "electronic", color: "#3b6e8c", vibe: "Future synth · 100 BPM", notes: [261.6, 293.7, 392.0, 523.3] },
    { id: "demo_07", name: "Resonance", artists: [{ id: "da_home", name: "HOME" }], album: { id: "dal_odyssey", name: "Odyssey" }, pool: "electronic", color: "#9c5c3e", vibe: "Chillwave · 100 BPM", notes: [233.1, 293.7, 349.2, 466.2] },
    { id: "demo_08", name: "Breathe Deeper", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_tsr", name: "The Slow Rush" }, pool: "electronic", color: "#8a4236", vibe: "Psychedelic disco · 124 BPM", notes: [261.6, 311.1, 392.0, 466.2] },
    { id: "demo_09", name: "The Less I Know The Better", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_curr", name: "Currents" }, pool: "indie", color: "#6e4b5f", vibe: "Psych-pop · 117 BPM", notes: [277.2, 329.6, 415.3, 493.9] },
    { id: "demo_10", name: "Let It Happen", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_curr", name: "Currents" }, pool: "indie", color: "#6e4b5f", vibe: "Neo-psychedelia · 125 BPM", notes: [246.9, 311.1, 370.0, 493.9] },
    { id: "demo_11", name: "Weird Fishes / Arpeggi", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_inrain", name: "In Rainbows" }, pool: "indie", color: "#965432", vibe: "Art rock · 153 BPM", notes: [246.9, 293.7, 370.0, 440.0] },
    { id: "demo_12", name: "Reckoner", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_inrain", name: "In Rainbows" }, pool: "indie", color: "#965432", vibe: "Art rock · 104 BPM", notes: [246.9, 329.6, 392.0, 493.9] },
    { id: "demo_13", name: "Dreams", artists: [{ id: "da_fm", name: "Fleetwood Mac" }], album: { id: "dal_rum", name: "Rumours" }, pool: "indie", color: "#6e6552", vibe: "Soft rock · 120 BPM", notes: [261.6, 329.6, 392.0, 440.0] },
    { id: "demo_14", name: "The Chain", artists: [{ id: "da_fm", name: "Fleetwood Mac" }], album: { id: "dal_rum", name: "Rumours" }, pool: "indie", color: "#6e6552", vibe: "Classic rock · 151 BPM", notes: [246.9, 293.7, 329.6, 440.0] },
    { id: "demo_15", name: "Redbone", artists: [{ id: "da_cg", name: "Childish Gambino" }], album: { id: "dal_aml", name: "Awaken, My Love!" }, pool: "indie", color: "#34636e", vibe: "Psychedelic soul · 80 BPM", notes: [207.7, 261.6, 311.1, 392.0] },
    { id: "demo_16", name: "Nights", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, pool: "indie", color: "#3b6e52", vibe: "Alt R&B · 90 BPM", notes: [261.6, 311.1, 392.0, 523.3] },
    { id: "demo_17", name: "Pink + White", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, pool: "indie", color: "#3b6e52", vibe: "Neo-soul · 80 BPM", notes: [220.0, 277.2, 329.6, 415.3] },
    { id: "demo_18", name: "Do I Wanna Know?", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_am", name: "AM" }, pool: "indie", color: "#3c4654", vibe: "Indie rock · 85 BPM", notes: [196.0, 233.1, 293.7, 392.0] },
    { id: "demo_19", name: "Electric Feel", artists: [{ id: "da_mgmt", name: "MGMT" }], album: { id: "dal_orac", name: "Oracular Spectacular" }, pool: "indie", color: "#3d7a64", vibe: "Indie pop · 103 BPM", notes: [233.1, 293.7, 349.2, 440.0] },
    { id: "demo_20", name: "Time to Pretend", artists: [{ id: "da_mgmt", name: "MGMT" }], album: { id: "dal_orac", name: "Oracular Spectacular" }, pool: "indie", color: "#3d7a64", vibe: "Synth-rock · 101 BPM", notes: [261.6, 329.6, 392.0, 523.3] }
  ];

  const DEMO_BONUS_TRACKS = [
    { id: "demo_21", name: "Something About Us", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, pool: "electronic", color: "#3d6b5e", vibe: "Downtempo · 100 BPM", notes: [220.0, 261.6, 329.6, 415.3] },
    { id: "demo_25", name: "Around the World", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, pool: "electronic", color: "#3d6b5e", vibe: "French house · 121 BPM", notes: [220.0, 261.6, 329.6, 440.0] },
    { id: "demo_22", name: "Wait", artists: [{ id: "da_m83", name: "M83" }], album: { id: "dal_hurry", name: "Hurry Up, We're Dreaming" }, pool: "electronic", color: "#2d5a7b", vibe: "Dream pop · 82 BPM", notes: [246.9, 293.7, 370.0, 493.9] },
    { id: "demo_23", name: "Jigsaw Falling Into Place", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_inrain", name: "In Rainbows" }, pool: "indie", color: "#965432", vibe: "Alt rock · 166 BPM", notes: [246.9, 293.7, 370.0, 440.0] },
    { id: "demo_24", name: "Self Control", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, pool: "indie", color: "#3b6e52", vibe: "R&B ballad · 78 BPM", notes: [207.7, 261.6, 311.1, 415.3] }
  ];

  // Top 12 tracks per Demo artist ordered by Spotify popularity/streams for H2H Mode
  const DEMO_H2H_CATALOG = {
    da_dp: [
      { id: "demo_03", name: "Get Lucky", artists: [{ id: "da_dp", name: "Daft Punk" }, { id: "da_pw", name: "Pharrell Williams" }], album: { id: "dal_ram", name: "Random Access Memories" }, color: "#8c6d3f", vibe: "Disco funk · #1 Hit", notes: [246.9, 293.7, 370.0, 493.9] },
      { id: "demo_02", name: "Instant Crush", artists: [{ id: "da_dp", name: "Daft Punk" }, { id: "da_jc", name: "Julian Casablancas" }], album: { id: "dal_ram", name: "Random Access Memories" }, color: "#8c6d3f", vibe: "Electro-rock · #2 Hit", notes: [293.7, 349.2, 440.0, 523.3] },
      { id: "demo_h_dp3", name: "One More Time", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, color: "#3d6b5e", vibe: "French house · #3 Hit", notes: [261.6, 329.6, 392.0, 523.3] },
      { id: "demo_25", name: "Around the World", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, color: "#3d6b5e", vibe: "French house · #4 Hit", notes: [220.0, 261.6, 329.6, 440.0] },
      { id: "demo_04", name: "Digital Love", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, color: "#3d6b5e", vibe: "French house · #5 Hit", notes: [220.0, 277.2, 329.6, 440.0] },
      { id: "demo_h_dp6", name: "Harder, Better, Faster, Stronger", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, color: "#3d6b5e", vibe: "Electro house · #6 Hit", notes: [246.9, 311.1, 370.0, 493.9] },
      { id: "demo_21", name: "Something About Us", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, color: "#3d6b5e", vibe: "Downtempo · #7 Hit", notes: [220.0, 261.6, 329.6, 415.3] },
      { id: "demo_h_dp8", name: "Lose Yourself to Dance", artists: [{ id: "da_dp", name: "Daft Punk" }, { id: "da_pw", name: "Pharrell Williams" }], album: { id: "dal_ram", name: "Random Access Memories" }, color: "#8c6d3f", vibe: "Disco funk · #8 Hit", notes: [233.1, 293.7, 349.2, 466.2] },
      { id: "demo_h_dp9", name: "Veridis Quo", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_disc", name: "Discovery" }, color: "#3d6b5e", vibe: "Synthwave · #9 Hit", notes: [196.0, 246.9, 293.7, 392.0] },
      { id: "demo_h_dp10", name: "Da Funk", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_hw", name: "Homework" }, color: "#7a3e32", vibe: "Acid house · #10 Hit", notes: [196.0, 233.1, 293.7, 392.0] },
      { id: "demo_h_dp11", name: "Giorgio by Moroder", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_ram", name: "Random Access Memories" }, color: "#8c6d3f", vibe: "Electronic suite · #11 Hit", notes: [220.0, 261.6, 329.6, 440.0] },
      { id: "demo_h_dp12", name: "Robot Rock", artists: [{ id: "da_dp", name: "Daft Punk" }], album: { id: "dal_haa", name: "Human After All" }, color: "#525866", vibe: "Electro rock · #12 Hit", notes: [246.9, 293.7, 370.0, 493.9] }
    ],
    da_ti: [
      { id: "demo_09", name: "The Less I Know The Better", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_curr", name: "Currents" }, color: "#6e4b5f", vibe: "Psych-pop · #1 Hit", notes: [277.2, 329.6, 415.3, 493.9] },
      { id: "demo_10", name: "Let It Happen", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_curr", name: "Currents" }, color: "#6e4b5f", vibe: "Neo-psychedelia · #2 Hit", notes: [246.9, 311.1, 370.0, 493.9] },
      { id: "demo_h_ti3", name: "Borderline", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_tsr", name: "The Slow Rush" }, color: "#8a4236", vibe: "Psych-pop · #3 Hit", notes: [246.9, 329.6, 392.0, 493.9] },
      { id: "demo_h_ti4", name: "Eventually", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_curr", name: "Currents" }, color: "#6e4b5f", vibe: "Synth-rock · #4 Hit", notes: [261.6, 311.1, 392.0, 466.2] },
      { id: "demo_08", name: "Breathe Deeper", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_tsr", name: "The Slow Rush" }, color: "#8a4236", vibe: "Psychedelic disco · #5 Hit", notes: [261.6, 311.1, 392.0, 466.2] },
      { id: "demo_h_ti6", name: "New Person, Same Old Mistakes", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_curr", name: "Currents" }, color: "#6e4b5f", vibe: "Synth psych · #6 Hit", notes: [233.1, 293.7, 349.2, 466.2] },
      { id: "demo_h_ti7", name: "Feels Like We Only Go Backwards", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_lon", name: "Lonerism" }, color: "#4e6e58", vibe: "Psych rock · #7 Hit", notes: [220.0, 277.2, 329.6, 440.0] },
      { id: "demo_h_ti8", name: "Elephant", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_lon", name: "Lonerism" }, color: "#4e6e58", vibe: "Glam psych · #8 Hit", notes: [196.0, 246.9, 293.7, 392.0] },
      { id: "demo_h_ti9", name: "Lost in Yesterday", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_tsr", name: "The Slow Rush" }, color: "#8a4236", vibe: "Disco psych · #9 Hit", notes: [246.9, 311.1, 370.0, 493.9] },
      { id: "demo_h_ti10", name: "Mind Mischief", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_lon", name: "Lonerism" }, color: "#4e6e58", vibe: "Psych rock · #10 Hit", notes: [233.1, 293.7, 349.2, 440.0] },
      { id: "demo_h_ti11", name: "Is It True", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_tsr", name: "The Slow Rush" }, color: "#8a4236", vibe: "Synth groove · #11 Hit", notes: [261.6, 329.6, 392.0, 523.3] },
      { id: "demo_h_ti12", name: "Yes I'm Changing", artists: [{ id: "da_ti", name: "Tame Impala" }], album: { id: "dal_curr", name: "Currents" }, color: "#6e4b5f", vibe: "Dream psych · #12 Hit", notes: [220.0, 261.6, 329.6, 415.3] }
    ],
    da_rh: [
      { id: "demo_h_rh1", name: "Creep", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_ph", name: "Pablo Honey" }, color: "#7a5338", vibe: "Alt rock · #1 Hit", notes: [196.0, 246.9, 293.7, 392.0] },
      { id: "demo_h_rh2", name: "No Surprises", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_okc", name: "OK Computer" }, color: "#446078", vibe: "Art rock · #2 Hit", notes: [261.6, 329.6, 392.0, 440.0] },
      { id: "demo_h_rh3", name: "Karma Police", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_okc", name: "OK Computer" }, color: "#446078", vibe: "Alt rock · #3 Hit", notes: [220.0, 261.6, 329.6, 392.0] },
      { id: "demo_11", name: "Weird Fishes / Arpeggi", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_inrain", name: "In Rainbows" }, color: "#965432", vibe: "Art rock · #4 Hit", notes: [246.9, 293.7, 370.0, 440.0] },
      { id: "demo_12", name: "Reckoner", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_inrain", name: "In Rainbows" }, color: "#965432", vibe: "Art rock · #5 Hit", notes: [246.9, 329.6, 392.0, 493.9] },
      { id: "demo_23", name: "Jigsaw Falling Into Place", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_inrain", name: "In Rainbows" }, color: "#965432", vibe: "Alt rock · #6 Hit", notes: [246.9, 293.7, 370.0, 440.0] },
      { id: "demo_h_rh7", name: "Exit Music (For a Film)", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_okc", name: "OK Computer" }, color: "#446078", vibe: "Art rock · #7 Hit", notes: [196.0, 246.9, 311.1, 392.0] },
      { id: "demo_h_rh8", name: "High and Dry", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_bends", name: "The Bends" }, color: "#5e4b40", vibe: "Alt rock · #8 Hit", notes: [220.0, 277.2, 329.6, 440.0] },
      { id: "demo_h_rh9", name: "Paranoid Android", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_okc", name: "OK Computer" }, color: "#446078", vibe: "Prog rock · #9 Hit", notes: [233.1, 293.7, 349.2, 466.2] },
      { id: "demo_h_rh10", name: "Fake Plastic Trees", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_bends", name: "The Bends" }, color: "#5e4b40", vibe: "Alt rock · #10 Hit", notes: [220.0, 261.6, 329.6, 415.3] },
      { id: "demo_h_rh11", name: "All I Need", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_inrain", name: "In Rainbows" }, color: "#965432", vibe: "Art rock · #11 Hit", notes: [207.7, 261.6, 311.1, 392.0] },
      { id: "demo_h_rh12", name: "Everything In Its Right Place", artists: [{ id: "da_rh", name: "Radiohead" }], album: { id: "dal_kida", name: "Kid A" }, color: "#4c5460", vibe: "Electronic art · #12 Hit", notes: [261.6, 311.1, 392.0, 523.3] }
    ],
    da_fo: [
      { id: "demo_17", name: "Pink + White", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, color: "#3b6e52", vibe: "Neo-soul · #1 Hit", notes: [220.0, 277.2, 329.6, 415.3] },
      { id: "demo_16", name: "Nights", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, color: "#3b6e52", vibe: "Alt R&B · #2 Hit", notes: [261.6, 311.1, 392.0, 523.3] },
      { id: "demo_h_fo3", name: "Thinkin Bout You", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_co", name: "channel ORANGE" }, color: "#9c562c", vibe: "R&B · #3 Hit", notes: [246.9, 293.7, 370.0, 493.9] },
      { id: "demo_24", name: "Self Control", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, color: "#3b6e52", vibe: "R&B ballad · #4 Hit", notes: [207.7, 261.6, 311.1, 415.3] },
      { id: "demo_h_fo5", name: "Lost", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_co", name: "channel ORANGE" }, color: "#9c562c", vibe: "Alt R&B · #5 Hit", notes: [261.6, 329.6, 392.0, 493.9] },
      { id: "demo_h_fo6", name: "Ivy", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, color: "#3b6e52", vibe: "Indie R&B · #6 Hit", notes: [220.0, 261.6, 329.6, 440.0] },
      { id: "demo_h_fo7", name: "Chanel", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_chanel", name: "Chanel (Single)" }, color: "#506478", vibe: "Alt R&B · #7 Hit", notes: [246.9, 311.1, 370.0, 493.9] },
      { id: "demo_h_fo8", name: "White Ferrari", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, color: "#3b6e52", vibe: "Ambient soul · #8 Hit", notes: [196.0, 246.9, 293.7, 392.0] },
      { id: "demo_h_fo9", name: "Pyramids", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_co", name: "channel ORANGE" }, color: "#9c562c", vibe: "Synth R&B · #9 Hit", notes: [233.1, 293.7, 349.2, 466.2] },
      { id: "demo_h_fo10", name: "Novacane", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_nu", name: "nostalgia, ULTRA" }, color: "#804e32", vibe: "Alt R&B · #10 Hit", notes: [220.0, 277.2, 329.6, 415.3] },
      { id: "demo_h_fo11", name: "Super Rich Kids", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_co", name: "channel ORANGE" }, color: "#9c562c", vibe: "Neo-soul · #11 Hit", notes: [261.6, 329.6, 392.0, 523.3] },
      { id: "demo_h_fo12", name: "Solo", artists: [{ id: "da_fo", name: "Frank Ocean" }], album: { id: "dal_blonde", name: "Blonde" }, color: "#3b6e52", vibe: "Organ soul · #12 Hit", notes: [207.7, 261.6, 311.1, 415.3] }
    ],
    da_am: [
      { id: "demo_18", name: "Do I Wanna Know?", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_am", name: "AM" }, color: "#3c4654", vibe: "Indie rock · #1 Hit", notes: [196.0, 233.1, 293.7, 392.0] },
      { id: "demo_h_am2", name: "505", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_fwn", name: "Favourite Worst Nightmare" }, color: "#504658", vibe: "Indie rock · #2 Hit", notes: [220.0, 261.6, 329.6, 440.0] },
      { id: "demo_h_am3", name: "Why'd You Only Call Me When You're High?", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_am", name: "AM" }, color: "#3c4654", vibe: "Indie rock · #3 Hit", notes: [233.1, 293.7, 349.2, 466.2] },
      { id: "demo_h_am4", name: "R U Mine?", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_am", name: "AM" }, color: "#3c4654", vibe: "Garage rock · #4 Hit", notes: [207.7, 246.9, 329.6, 415.3] },
      { id: "demo_h_am5", name: "Fluorescent Adolescent", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_fwn", name: "Favourite Worst Nightmare" }, color: "#504658", vibe: "Indie rock · #5 Hit", notes: [246.9, 311.1, 370.0, 493.9] },
      { id: "demo_h_am6", name: "I Wanna Be Yours", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_am", name: "AM" }, color: "#3c4654", vibe: "Slow rock · #6 Hit", notes: [220.0, 261.6, 329.6, 440.0] },
      { id: "demo_h_am7", name: "Arabella", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_am", name: "AM" }, color: "#3c4654", vibe: "Psychedelic rock · #7 Hit", notes: [196.0, 246.9, 293.7, 392.0] },
      { id: "demo_h_am8", name: "Snap Out of It", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_am", name: "AM" }, color: "#3c4654", vibe: "Indie pop · #8 Hit", notes: [246.9, 311.1, 370.0, 493.9] },
      { id: "demo_h_am9", name: "Knee Socks", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_am", name: "AM" }, color: "#3c4654", vibe: "Desert rock · #9 Hit", notes: [207.7, 261.6, 311.1, 415.3] },
      { id: "demo_h_am10", name: "I Bet You Look Good on the Dancefloor", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_wpst", name: "Whatever People Say I Am..." }, color: "#60584c", vibe: "Garage punk · #10 Hit", notes: [261.6, 329.6, 392.0, 523.3] },
      { id: "demo_h_am11", name: "Mardy Bum", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_wpst", name: "Whatever People Say I Am..." }, color: "#60584c", vibe: "Indie rock · #11 Hit", notes: [246.9, 293.7, 370.0, 440.0] },
      { id: "demo_h_am12", name: "When the Sun Goes Down", artists: [{ id: "da_am", name: "Arctic Monkeys" }], album: { id: "dal_wpst", name: "Whatever People Say I Am..." }, color: "#60584c", vibe: "Post-punk · #12 Hit", notes: [220.0, 277.2, 329.6, 440.0] }
    ]
  };

  let activeAudioCtx = null;
  let activeAudioTimer = null;
  let playingDemoTrackId = null;

  function stopDemoAudio() {
    if (activeAudioTimer) {
      clearTimeout(activeAudioTimer);
      activeAudioTimer = null;
    }
    if (activeAudioCtx) {
      try { activeAudioCtx.close(); } catch { /* noop */ }
      activeAudioCtx = null;
    }
    playingDemoTrackId = null;
    document.querySelectorAll(".demo-player.playing").forEach(el => {
      el.classList.remove("playing");
      const btn = el.querySelector("[data-demo-play]");
      if (btn) btn.textContent = "Play Synth Preview";
    });
  }

  function toggleDemoAudio(trackId, containerEl) {
    if (playingDemoTrackId === trackId) {
      stopDemoAudio();
      return;
    }
    stopDemoAudio();

    const allH2hDemo = Object.values(DEMO_H2H_CATALOG).flat();
    const meta = [...DEMO_TRACKS, ...DEMO_BONUS_TRACKS, ...allH2hDemo].find(t => t.id === trackId);
    if (!meta) return;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      showStatus("Web Audio API is not supported in this browser.", true);
      return;
    }

    const ctx = new AudioContextClass();
    activeAudioCtx = ctx;
    playingDemoTrackId = trackId;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.11, now);
    master.connect(ctx.destination);

    // Play a soft warm arpeggiated chord loop (~3.6s)
    const pattern = [...meta.notes, ...meta.notes.slice().reverse()];
    pattern.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.4);
      gain.gain.setValueAtTime(0.001, now + i * 0.4);
      gain.gain.exponentialRampToValueAtTime(0.7, now + i * 0.4 + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.4 + 0.55);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now + i * 0.4);
      osc.stop(now + i * 0.4 + 0.58);
    });

    containerEl.classList.add("playing");
    const btn = containerEl.querySelector("[data-demo-play]");
    if (btn) btn.textContent = "Stop Preview";

    activeAudioTimer = setTimeout(() => {
      stopDemoAudio();
    }, pattern.length * 400 + 300);
  }

  // =========================================================
  // APPLICATION STATE
  // =========================================================
  let isDemoMode = false;
  let currentUser = null;
  let battleMode = "pool";      // "pool" | "h2h"
  let h2hState = null;          // active Artist H2H series
  let h2hArtistsList = [];      // [{ id, name, source }]
  let activePool = [];          // array of song IDs currently battling
  let currentPair = null;       // [idA, idB]
  let pinnedSongId = null;      // fixed song ID for calibration battles
  let undoStack = [];           // [{ pair, snapshot, h2hSnapshot, pinnedSnapshot }]
  let recentPairs = [];         // ["a|b", ...] cooldown queue
  let recentTrackIds = [];      // last shown track IDs
  let searchedSimilarArtists = new Set();
  let sessionBattles = 0;
  let pendingImportMode = "replace";

  let currentRankingKind = "songs";

  const rankingUI = {
    songs: { view: "table", sort: "elo", minMatches: 1, scope: "all", query: "" },
    artists: { view: "table", sort: "elo", minMatches: 1, scope: "all", query: "" },
    albums: { view: "table", sort: "elo", minMatches: 1, scope: "all", query: "" }
  };

  function defaultState() {
    return {
      songs: {},
      artists: {},
      albums: {},
      blocked: {
        songs: {},   // id -> { id, name, artistNames, ts }
        artists: {}  // id -> { id, name, ts }
      },
      history: [],
      totalBattles: 0,
      biggestUpset: null, // { ts, winnerId, loserId, eloGap, expectedProb }
      fitStats: { avgSurpriseBits: null, explainedPct: null },
      settings: {
        ratingMode: "mle", // "mle" (Global Min-Surprise) | "sequential"
        dynamicK: true,
        multiArtist: true,
        blindMode: false
      }
    };
  }

  function storageKey() {
    return isDemoMode ? LS_STATE_DEMO : LS_STATE_REAL;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(storageKey());
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        blocked: {
          songs: parsed.blocked?.songs || {},
          artists: parsed.blocked?.artists || {}
        },
        fitStats: { ...defaultState().fitStats, ...(parsed.fitStats || {}) },
        settings: { ...defaultState().settings, ...(parsed.settings || {}) }
      };
    } catch {
      return defaultState();
    }
  }

  let state = defaultState();

  function compactOldHistoryDeltas() {
    for (let i = MAX_DELTA_CACHE; i < state.history.length; i++) {
      const h = state.history[i];
      if (h && (h.songDelta || h.artistDelta || h.albumDelta)) {
        state.history[i] = { ts: h.ts, aId: h.aId, bId: h.bId, scoreA: h.scoreA };
      }
    }
  }

  function saveState() {
    compactOldHistoryDeltas();
    try {
      localStorage.setItem(storageKey(), JSON.stringify(state));
    } catch {
      // Strip all cached delta display objects before touching any matchup
      state.history = state.history.map(h => ({ ts: h.ts, aId: h.aId, bId: h.bId, scoreA: h.scoreA }));
      try {
        localStorage.setItem(storageKey(), JSON.stringify(state));
      } catch {
        showStatus("Browser storage is full. Export a JSON backup in Data & Export.", true);
      }
    }
  }

  // =========================================================
  // ELO ENGINE
  // =========================================================
  function expectedScore(ratingA, ratingB) {
    return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  }

  function getKFactor(entity, isSong) {
    if (!state.settings.dynamicK) {
      return Math.max(MIN_K_FACTOR, isSong ? 32 : 24);
    }
    const m = entity.matches || 0;
    if (isSong) {
      if (m < 8) return 40;
      if (m < 20) return 28;
      return Math.max(MIN_K_FACTOR, 18);
    }
    if (m < 10) return 28;
    if (m < 24) return 20;
    return Math.max(MIN_K_FACTOR, 14);
  }

  function applyEntityUpdate(entity, expected, actualScore, k) {
    const clampedK = Math.max(MIN_K_FACTOR, k);
    const delta = Math.round(clampedK * (actualScore - expected));
    entity.elo += delta;
    entity.peakElo = Math.max(entity.peakElo ?? entity.elo, entity.elo);
    entity.matches = (entity.matches || 0) + 1;
    entity.lastDelta = delta;

    if (actualScore === 1) {
      entity.wins = (entity.wins || 0) + 1;
      entity.streak = Math.max(0, entity.streak || 0) + 1;
      entity.bestStreak = Math.max(entity.bestStreak || 0, entity.streak);
    } else if (actualScore === 0) {
      entity.losses = (entity.losses || 0) + 1;
      entity.streak = 0;
    } else {
      entity.ties = (entity.ties || 0) + 1;
    }
    return delta;
  }

  function applyEloPair(entityA, entityB, scoreA, isSong) {
    const expA = expectedScore(entityA.elo, entityB.elo);
    const expB = 1 - expA;
    const kA = getKFactor(entityA, isSong);
    const kB = getKFactor(entityB, isSong);
    const deltaA = applyEntityUpdate(entityA, expA, scoreA, kA);
    const deltaB = applyEntityUpdate(entityB, expB, 1 - scoreA, kB);
    return { deltaA, deltaB, expA };
  }

  function updateArtistsElo(songA, songB, scoreA) {
    const idsA = state.settings.multiArtist && songA.artistIds?.length
      ? songA.artistIds
      : [songA.primaryArtistId];
    const idsB = state.settings.multiArtist && songB.artistIds?.length
      ? songB.artistIds
      : [songB.primaryArtistId];

    const setB = new Set(idsB.filter(Boolean));
    const setA = new Set(idsA.filter(Boolean));

    // Exclude shared artists so collabs vs same artist don't distort Elo
    const uniqueA = idsA.filter(id => id && !setB.has(id) && state.artists[id]).map(id => state.artists[id]);
    const uniqueB = idsB.filter(id => id && !setA.has(id) && state.artists[id]).map(id => state.artists[id]);

    if (uniqueA.length === 0 || uniqueB.length === 0) return null;

    const avgA = uniqueA.reduce((s, a) => s + a.elo, 0) / uniqueA.length;
    const avgB = uniqueB.reduce((s, a) => s + a.elo, 0) / uniqueB.length;
    const expA = expectedScore(avgA, avgB);
    const expB = 1 - expA;

    const scaleA = 1 / Math.sqrt(uniqueA.length);
    const scaleB = 1 / Math.sqrt(uniqueB.length);

    let primaryDeltaA = 0;
    let primaryDeltaB = 0;

    uniqueA.forEach((art, idx) => {
      const k = Math.max(MIN_K_FACTOR, getKFactor(art, false) * scaleA);
      const d = applyEntityUpdate(art, expA, scoreA, k);
      if (idx === 0) primaryDeltaA = d;
    });
    uniqueB.forEach((art, idx) => {
      const k = Math.max(MIN_K_FACTOR, getKFactor(art, false) * scaleB);
      const d = applyEntityUpdate(art, expB, 1 - scoreA, k);
      if (idx === 0) primaryDeltaB = d;
    });

    return { deltaA: primaryDeltaA, deltaB: primaryDeltaB, countA: uniqueA.length, countB: uniqueB.length };
  }

  function getTier(elo) {
    if (elo >= 1320) return "S";
    if (elo >= 1250) return "A";
    if (elo >= 1180) return "B";
    if (elo >= 1110) return "C";
    return "D";
  }

  function getConfidence(matches) {
    if (matches >= 8) return { label: "Established", established: true };
    if (matches >= 3) return { label: "Calibrating", established: false };
    return { label: "Provisional", established: false };
  }

  function ensureTrackInState(track) {
    if (!track || !track.id) return null;
    if (track.type && track.type !== "track") return null;

    const artistsArr = (track.artists && track.artists.length)
      ? track.artists
      : [{ id: "unknown_artist", name: "Unknown Artist" }];
    const primaryArtist = artistsArr[0];
    const album = track.album || { id: "unknown_album", name: "Unknown Album", images: [] };
    const image = (album.images && album.images[0] && album.images[0].url) || "";

    if (!state.songs[track.id]) {
      state.songs[track.id] = {
        id: track.id,
        name: track.name,
        artistIds: artistsArr.map(a => a.id).filter(Boolean),
        artistNames: artistsArr.map(a => a.name).join(", "),
        primaryArtistId: primaryArtist.id,
        albumId: album.id,
        albumName: album.name,
        image,
        color: track.color || "",
        vibe: track.vibe || "",
        isDemo: Boolean(track.isDemo),
        url: track.external_urls?.spotify || (track.isDemo ? "" : `https://open.spotify.com/track/${track.id}`),
        elo: INITIAL_ELO,
        peakElo: INITIAL_ELO,
        wins: 0, losses: 0, ties: 0, matches: 0,
        streak: 0, bestStreak: 0, lastDelta: 0
      };
    } else if (image && !state.songs[track.id].image) {
      state.songs[track.id].image = image;
    }

    for (const art of artistsArr) {
      if (!art.id) continue;
      if (!state.artists[art.id]) {
        state.artists[art.id] = {
          id: art.id,
          name: art.name,
          image,
          color: track.color || "",
          url: art.external_urls?.spotify || (track.isDemo ? "" : `https://open.spotify.com/artist/${art.id}`),
          elo: INITIAL_ELO,
          peakElo: INITIAL_ELO,
          wins: 0, losses: 0, ties: 0, matches: 0,
          streak: 0, bestStreak: 0, lastDelta: 0
        };
      }
    }

    if (album.id && !state.albums[album.id]) {
      state.albums[album.id] = {
        id: album.id,
        name: album.name,
        artistName: primaryArtist.name,
        image,
        color: track.color || "",
        url: album.external_urls?.spotify || (track.isDemo ? "" : `https://open.spotify.com/album/${album.id}`),
        elo: INITIAL_ELO,
        peakElo: INITIAL_ELO,
        wins: 0, losses: 0, ties: 0, matches: 0,
        streak: 0, bestStreak: 0, lastDelta: 0
      };
    }

    return track.id;
  }

  function resetEntityStats(entity) {
    entity.elo = INITIAL_ELO;
    entity.peakElo = INITIAL_ELO;
    entity.wins = 0;
    entity.losses = 0;
    entity.ties = 0;
    entity.matches = 0;
    entity.streak = 0;
    entity.bestStreak = 0;
    entity.lastDelta = 0;
    entity.fisherInfo = PRIOR_LAMBDA;
  }

  function recordOutcomeStats(entity, outcome) {
    entity.matches += 1;
    if (outcome === 1) {
      entity.wins += 1;
      entity.streak += 1;
      entity.bestStreak = Math.max(entity.bestStreak, entity.streak);
    } else if (outcome === 0) {
      entity.losses += 1;
      entity.streak = 0;
    } else {
      entity.ties += 1;
    }
  }

  function getDistinctArtistSides(songA, songB) {
    const idsA = state.settings.multiArtist && songA.artistIds?.length
      ? songA.artistIds
      : [songA.primaryArtistId];
    const idsB = state.settings.multiArtist && songB.artistIds?.length
      ? songB.artistIds
      : [songB.primaryArtistId];

    const uniqIdsA = [...new Set(idsA.filter(Boolean))];
    const uniqIdsB = [...new Set(idsB.filter(Boolean))];
    const setB = new Set(uniqIdsB);
    const setA = new Set(uniqIdsA);

    return {
      uniqueA: uniqIdsA.filter(id => !setB.has(id) && state.artists[id]),
      uniqueB: uniqIdsB.filter(id => !setA.has(id) && state.artists[id])
    };
  }

  // Minimizes total cross-entropy ("surprise") + weak Gaussian prior around 1200.
  // Gentle recency tail beyond FULL_WEIGHT_WINDOW caps Fisher info so effective K stays >= 10.
  function solveBradleyTerryElo(entityMap, edges) {
    const adj = {};
    const seen = {};
    const addDirected = (from, to, weightedScore, weight) => {
      if (!adj[from]) adj[from] = new Map();
      const prev = adj[from].get(to);
      if (prev) {
        prev.s += weightedScore;
        prev.w += weight;
      } else {
        adj[from].set(to, { opp: to, s: weightedScore, w: weight });
      }
    };

    // edges is chronological oldest -> newest; walk newest -> oldest so latest battles stay full-weight
    for (let i = edges.length - 1; i >= 0; i--) {
      const e = edges[i];
      if (!entityMap[e.aId] || !entityMap[e.bId] || e.aId === e.bId) continue;
      const baseW = e.weight ?? 1;
      const cA = seen[e.aId] || 0;
      seen[e.aId] = cA + 1;
      const cB = seen[e.bId] || 0;
      seen[e.bId] = cB + 1;

      const wA = cA < FULL_WEIGHT_WINDOW
        ? baseW
        : baseW * Math.pow(TAIL_DECAY, cA - FULL_WEIGHT_WINDOW + 1);
      const wB = cB < FULL_WEIGHT_WINDOW
        ? baseW
        : baseW * Math.pow(TAIL_DECAY, cB - FULL_WEIGHT_WINDOW + 1);

      addDirected(e.aId, e.bId, wA * e.scoreA, wA);
      addDirected(e.bId, e.aId, wB * (1 - e.scoreA), wB);
    }

    const activeIds = Object.keys(adj);
    if (activeIds.length === 0) return;

    const u = {};
    const adjLists = {};
    for (const id of activeIds) {
      u[id] = 0;
      adjLists[id] = Array.from(adj[id].values());
    }

    for (let iter = 0; iter < 50; iter++) {
      let maxStep = 0;
      for (const id of activeIds) {
        const ui = u[id];
        let grad = PRIOR_LAMBDA * ui;
        let hess = PRIOR_LAMBDA;
        const list = adjLists[id];
        for (let k = 0; k < list.length; k++) {
          const edge = list[k];
          const p = 1 / (1 + Math.exp(-(ui - u[edge.opp])));
          grad += edge.w * p - edge.s;
          hess += edge.w * p * (1 - p);
        }
        let step = -grad / hess;
        if (step > 1.5) step = 1.5;
        else if (step < -1.5) step = -1.5;
        u[id] = ui + step;
        const absStep = Math.abs(step);
        if (absStep > maxStep) maxStep = absStep;
      }
      if (maxStep < 1e-6) break;
    }

    const maxFisherForMinK = (1 / (MIN_K_FACTOR * ELO_SCALE)) - 0.25;
    // Store converged Elos and capped Fisher information (Hessian diagonal)
    for (const id of activeIds) {
      const ent = entityMap[id];
      const ui = u[id];
      let hess = PRIOR_LAMBDA;
      const list = adjLists[id];
      for (let k = 0; k < list.length; k++) {
        const edge = list[k];
        const p = 1 / (1 + Math.exp(-(ui - u[edge.opp])));
        hess += edge.w * p * (1 - p);
      }
      ent.elo = Math.round(INITIAL_ELO + ui / ELO_SCALE);
      ent.peakElo = ent.elo;
      ent.fisherInfo = Math.min(hess, maxFisherForMinK);
    }
  }

  function updateFitMetricsAndUpsets() {
    let totalSurprise = 0;
    let totalCount = 0;
    let decisiveCount = 0;
    let explainedCount = 0;
    let biggestUpset = null;

    for (const h of state.history) {
      const songA = state.songs[h.aId];
      const songB = state.songs[h.bId];
      if (!songA || !songB) continue;

      const rawP = expectedScore(songA.elo, songB.elo);
      const p = Math.min(1 - 1e-6, Math.max(1e-6, rawP));
      totalSurprise += -(h.scoreA * Math.log2(p) + (1 - h.scoreA) * Math.log2(1 - p));
      totalCount += 1;

      if (h.scoreA === 1) {
        decisiveCount += 1;
        if (songA.elo >= songB.elo) explainedCount += 1;
        else {
          const gap = songB.elo - songA.elo;
          if (!biggestUpset || gap > biggestUpset.eloGap) {
            biggestUpset = { ts: h.ts, winnerId: h.aId, loserId: h.bId, eloGap: gap, expectedProb: rawP };
          }
        }
      } else if (h.scoreA === 0) {
        decisiveCount += 1;
        if (songB.elo >= songA.elo) explainedCount += 1;
        else {
          const gap = songA.elo - songB.elo;
          if (!biggestUpset || gap > biggestUpset.eloGap) {
            biggestUpset = { ts: h.ts, winnerId: h.bId, loserId: h.aId, eloGap: gap, expectedProb: 1 - rawP };
          }
        }
      }
    }

    state.fitStats = {
      avgSurpriseBits: totalCount > 0 ? totalSurprise / totalCount : null,
      explainedPct: decisiveCount > 0 ? Math.round((explainedCount / decisiveCount) * 100) : null
    };
    if (state.settings.ratingMode === "mle") {
      state.biggestUpset = biggestUpset;
    }
  }

  function isArtistQualified(art) {
    return Boolean(art && !isArtistBlocked(art.id) && (art.ratedSongsCount || 0) >= MIN_ARTIST_RATED_SONGS);
  }

  function isAlbumQualified(alb) {
    return Boolean(alb && (alb.ratedSongsCount || 0) >= MIN_ALBUM_RATED_SONGS);
  }

  function recomputeArtistAndAlbumAggregates() {
    const artistSongs = new Map();
    const albumSongs = new Map();

    for (const song of Object.values(state.songs)) {
      if (!song || isSongBlocked(song) || (song.matches || 0) <= 0) continue;

      const artistIds = state.settings.multiArtist && song.artistIds?.length
        ? [...new Set(song.artistIds.filter(Boolean))]
        : (song.primaryArtistId ? [song.primaryArtistId] : []);

      for (const aid of artistIds) {
        if (!state.artists[aid]) continue;
        if (!artistSongs.has(aid)) artistSongs.set(aid, []);
        artistSongs.get(aid).push(song);
      }

      if (song.albumId && state.albums[song.albumId]) {
        if (!albumSongs.has(song.albumId)) albumSongs.set(song.albumId, []);
        albumSongs.get(song.albumId).push(song);
      }
    }

    for (const art of Object.values(state.artists)) {
      const list = (artistSongs.get(art.id) || []).sort((a, b) => b.elo - a.elo || b.wins - a.wins);
      art.ratedSongsCount = list.length;
      const top = list.slice(0, ARTIST_TOP_N);
      art.topSongsCount = top.length;

      if (top.length > 0) {
        art.elo = Math.round(top.reduce((sum, s) => sum + s.elo, 0) / top.length);
        art.peakElo = art.elo;
        art.wins = list.reduce((sum, s) => sum + (s.wins || 0), 0);
        art.losses = list.reduce((sum, s) => sum + (s.losses || 0), 0);
        art.ties = list.reduce((sum, s) => sum + (s.ties || 0), 0);
        art.matches = list.reduce((sum, s) => sum + (s.matches || 0), 0);
      } else {
        art.elo = INITIAL_ELO;
        art.peakElo = INITIAL_ELO;
        art.wins = 0;
        art.losses = 0;
        art.ties = 0;
        art.matches = 0;
      }
    }

    for (const alb of Object.values(state.albums)) {
      const list = albumSongs.get(alb.id) || [];
      alb.ratedSongsCount = list.length;
      if (list.length > 0 && (alb.matches || 0) === 0) {
        // Fallback if all rated songs on this album only fought intra-album
        alb.elo = Math.round(list.reduce((sum, s) => sum + s.elo, 0) / list.length);
        alb.peakElo = alb.elo;
      }
    }
  }

  function recomputeAllFromHistory() {
    Object.values(state.songs).forEach(resetEntityStats);
    Object.values(state.artists).forEach(resetEntityStats);
    Object.values(state.albums).forEach(resetEntityStats);
    state.biggestUpset = null;

    const isSequential = state.settings.ratingMode === "sequential";
    const songEdges = [];
    const albumEdges = [];
    let validBattles = 0;

    // Traverse oldest -> newest so streaks (and optional sequential replay) are chronological
    for (let i = state.history.length - 1; i >= 0; i--) {
      const h = state.history[i];
      const songA = state.songs[h.aId];
      const songB = state.songs[h.bId];
      if (!songA || !songB) continue;
      validBattles += 1;

      const albA = state.albums[songA.albumId];
      const albB = state.albums[songB.albumId];
      const hasDistinctAlbums = Boolean(albA && albB && albA.id !== albB.id);

      if (isSequential) {
        const preEloA = songA.elo;
        const preEloB = songB.elo;
        const sD = applyEloPair(songA, songB, h.scoreA, true);
        if (h.scoreA === 1 && preEloA < preEloB) {
          const gap = preEloB - preEloA;
          if (!state.biggestUpset || gap > state.biggestUpset.eloGap) {
            state.biggestUpset = { ts: h.ts, winnerId: h.aId, loserId: h.bId, eloGap: gap, expectedProb: sD.expA };
          }
        } else if (h.scoreA === 0 && preEloB < preEloA) {
          const gap = preEloA - preEloB;
          if (!state.biggestUpset || gap > state.biggestUpset.eloGap) {
            state.biggestUpset = { ts: h.ts, winnerId: h.bId, loserId: h.aId, eloGap: gap, expectedProb: 1 - sD.expA };
          }
        }
        if (hasDistinctAlbums) applyEloPair(albA, albB, h.scoreA, false);
      } else {
        recordOutcomeStats(songA, h.scoreA);
        recordOutcomeStats(songB, 1 - h.scoreA);
        songEdges.push({ aId: h.aId, bId: h.bId, scoreA: h.scoreA, weight: 1 });

        if (hasDistinctAlbums) {
          recordOutcomeStats(albA, h.scoreA);
          recordOutcomeStats(albB, 1 - h.scoreA);
          albumEdges.push({ aId: albA.id, bId: albB.id, scoreA: h.scoreA, weight: 1 });
        }
      }
    }

    if (!isSequential) {
      solveBradleyTerryElo(state.songs, songEdges);
      solveBradleyTerryElo(state.albums, albumEdges);
    }

    recomputeArtistAndAlbumAggregates();
    state.totalBattles = Math.max(validBattles, state.history.length);
    updateFitMetricsAndUpsets();
  }

  function recordBattle(scoreA) {
    if (!currentPair) return;
    stopDemoAudio();

    const [idA, idB] = currentPair;
    const songA = state.songs[idA];
    const songB = state.songs[idB];
    if (!songA || !songB) return;

    // Save snapshot for Undo
    undoStack.push({
      pair: [idA, idB],
      snapshot: JSON.stringify(state),
      h2hSnapshot: h2hState ? JSON.stringify(h2hState) : null,
      pinnedSnapshot: pinnedSongId
    });
    if (undoStack.length > MAX_UNDO) undoStack.shift();

    const preSongA = songA.elo;
    const preSongB = songB.elo;
    const { uniqueA, uniqueB } = getDistinctArtistSides(songA, songB);
    const artA = uniqueA.length ? state.artists[uniqueA[0]] : null;
    const artB = uniqueB.length ? state.artists[uniqueB[0]] : null;
    const preArtA = artA ? artA.elo : null;
    const preArtB = artB ? artB.elo : null;
    const albA = state.albums[songA.albumId];
    const albB = state.albums[songB.albumId];
    const hasDistinctAlbums = Boolean(albA && albB && albA.id !== albB.id);
    const preAlbA = hasDistinctAlbums ? albA.elo : null;
    const preAlbB = hasDistinctAlbums ? albB.elo : null;

    const entry = {
      ts: Date.now(),
      aId: idA,
      bId: idB,
      scoreA
    };

    let songDelta;
    let artistDelta = null;
    let albumDelta = null;

    if (state.settings.ratingMode === "sequential") {
      songDelta = applyEloPair(songA, songB, scoreA, true);
      if (scoreA === 1 && preSongA < preSongB) {
        const gap = preSongB - preSongA;
        if (!state.biggestUpset || gap > state.biggestUpset.eloGap) {
          state.biggestUpset = { ts: entry.ts, winnerId: idA, loserId: idB, eloGap: gap, expectedProb: songDelta.expA };
        }
      } else if (scoreA === 0 && preSongB < preSongA) {
        const gap = preSongA - preSongB;
        if (!state.biggestUpset || gap > state.biggestUpset.eloGap) {
          state.biggestUpset = { ts: entry.ts, winnerId: idB, loserId: idA, eloGap: gap, expectedProb: 1 - songDelta.expA };
        }
      }
      if (hasDistinctAlbums) albumDelta = applyEloPair(albA, albB, scoreA, false);
      recomputeArtistAndAlbumAggregates();
      if (artA && artB) {
        artistDelta = { deltaA: artA.elo - preArtA, deltaB: artB.elo - preArtB };
      }

      state.history.unshift(entry);
      state.totalBattles += 1;
      updateFitMetricsAndUpsets();
    } else {
      // Global Minimum-Surprise Elo: append match to full history and solve globally
      state.history.unshift(entry);
      recomputeAllFromHistory();
      songDelta = { deltaA: songA.elo - preSongA, deltaB: songB.elo - preSongB };
      if (artA && artB) {
        artistDelta = { deltaA: artA.elo - preArtA, deltaB: artB.elo - preArtB };
      }
      if (hasDistinctAlbums) {
        albumDelta = { deltaA: albA.elo - preAlbA, deltaB: albB.elo - preAlbB };
      }
    }

    entry.songDelta = songDelta;
    entry.artistDelta = artistDelta;
    entry.albumDelta = albumDelta;
    sessionBattles += 1;

    if (battleMode === "h2h" && h2hState && !h2hState.finished) {
      const round = h2hState.rounds[h2hState.idx];
      if (round) {
        round.scoreA = scoreA;
        if (scoreA === 1) h2hState.scoreA += 1;
        else if (scoreA === 0) h2hState.scoreB += 1;
        else h2hState.ties += 1;
        h2hState.idx += 1;
      }
    }

    saveState();
    if (navigator.vibrate) navigator.vibrate(10);
    showDeltaToast(songA, songB, scoreA, songDelta, artistDelta, albumDelta);
    updatePoolMeta();
    document.getElementById("undoBtn").disabled = undoStack.length === 0;
    nextMatch();
  }

  function undoLastBattle() {
    const last = undoStack.pop();
    if (!last) return;
    stopDemoAudio();
    state = JSON.parse(last.snapshot);
    h2hState = last.h2hSnapshot ? JSON.parse(last.h2hSnapshot) : null;
    if (battleMode === "pool") {
      pinnedSongId = last.pinnedSnapshot && state.songs[last.pinnedSnapshot] && !isSongBlocked(state.songs[last.pinnedSnapshot])
        ? last.pinnedSnapshot
        : null;
    }
    if (!last.wasSkip) {
      sessionBattles = Math.max(0, sessionBattles - 1);
    }
    saveState();
    if (navigator.vibrate) navigator.vibrate(8);
    currentPair = last.pair;
    if (battleMode === "h2h" && h2hState) {
      document.getElementById("h2hSummaryCard").classList.add("hidden");
      document.getElementById("h2hScoreboard").classList.remove("hidden");
      document.getElementById("arenaContainer").classList.remove("hidden");
      renderH2hScoreboard();
    } else if (currentPair) {
      document.getElementById("arenaEmpty").classList.add("hidden");
      document.getElementById("arenaContainer").classList.remove("hidden");
    }
    renderCalibrationBanner();
    renderArena();
    updatePoolMeta();
    document.getElementById("undoBtn").disabled = undoStack.length === 0;
    const toast = document.getElementById("deltaToast");
    toast.innerHTML = `<span>${last.wasSkip ? "Reverted skip." : "Reverted last battle. Ratings restored."}</span>`;
    toast.classList.add("show");
  }

  // =========================================================
  // PERMANENT BLOCKLIST (SONGS & ARTISTS)
  // =========================================================
  function ensureBlockedShape() {
    if (!state.blocked) state.blocked = { songs: {}, artists: {} };
    if (!state.blocked.songs) state.blocked.songs = {};
    if (!state.blocked.artists) state.blocked.artists = {};
  }

  function isArtistBlocked(artistId) {
    return Boolean(artistId && state.blocked?.artists?.[artistId]);
  }

  function isSongBlocked(song) {
    if (!song) return false;
    if (state.blocked?.songs?.[song.id]) return true;
    const ids = song.artistIds?.length ? song.artistIds : (song.primaryArtistId ? [song.primaryArtistId] : []);
    return ids.some(id => isArtistBlocked(id));
  }

  function blockSong(songId) {
    const song = state.songs[songId];
    if (!song) return;
    ensureBlockedShape();
    state.blocked.songs[songId] = {
      id: songId,
      name: song.name,
      artistNames: song.artistNames || "",
      ts: Date.now()
    };
    activePool = activePool.filter(id => id !== songId);
    if (pinnedSongId === songId) pinnedSongId = null;
    recomputeArtistAndAlbumAggregates();
    saveState();
    if (navigator.vibrate) navigator.vibrate(14);
    updatePoolMeta();
    showStatus(`Blocked "${song.name}" forever.`, false, true);
    if (currentPair && currentPair.includes(songId)) nextMatch();
  }

  function blockArtist(artistId, artistName) {
    if (!artistId) return;
    ensureBlockedShape();
    const label = artistName || state.artists[artistId]?.name || "Artist";
    state.blocked.artists[artistId] = {
      id: artistId,
      name: label,
      ts: Date.now()
    };
    const before = activePool.length;
    activePool = activePool.filter(id => !isSongBlocked(state.songs[id]));
    if (pinnedSongId && isSongBlocked(state.songs[pinnedSongId])) pinnedSongId = null;
    const removed = before - activePool.length;
    recomputeArtistAndAlbumAggregates();
    saveState();
    if (navigator.vibrate) navigator.vibrate(16);
    updatePoolMeta();
    showStatus(`Blocked artist "${label}" forever (${removed} removed from pool).`, false, true);
    if (currentPair && currentPair.some(id => isSongBlocked(state.songs[id]))) nextMatch();
  }

  function unblockSong(songId) {
    if (!state.blocked?.songs?.[songId]) return;
    const name = state.blocked.songs[songId].name;
    delete state.blocked.songs[songId];
    recomputeArtistAndAlbumAggregates();
    saveState();
    renderDataTab();
    showStatus(`Unblocked "${name}". Reload a pool to include it again.`, false, true);
  }

  function unblockArtist(artistId) {
    if (!state.blocked?.artists?.[artistId]) return;
    const name = state.blocked.artists[artistId].name;
    delete state.blocked.artists[artistId];
    recomputeArtistAndAlbumAggregates();
    saveState();
    renderDataTab();
    showStatus(`Unblocked artist "${name}". Reload a pool to include their songs again.`, false, true);
  }

  function openBlockSheet(songId) {
    const song = state.songs[songId];
    if (!song) return;
    document.getElementById("blockModalTitle").textContent = "Block Forever?";
    document.getElementById("blockModalSubtitle").textContent =
      `"${song.name}" won't appear in battles, rankings, or exports. You can undo this anytime in Data.`;

    const actionsEl = document.getElementById("blockModalActions");
    const artistIds = song.artistIds?.length
      ? [...new Set(song.artistIds)]
      : (song.primaryArtistId ? [song.primaryArtistId] : []);

    const artistButtons = artistIds.map(aid => {
      const aName = state.artists[aid]?.name || song.artistNames || "Artist";
      return `
        <button class="btn btn-danger" type="button" data-block-artist="${esc(aid)}" data-block-artist-name="${esc(aName)}">
          Block artist &ldquo;${esc(aName)}&rdquo; (all songs)
        </button>
      `;
    }).join("");

    actionsEl.innerHTML = `
      <button class="btn btn-secondary" type="button" data-block-song="${esc(song.id)}">
        Block song &ldquo;${esc(song.name)}&rdquo;
      </button>
      ${artistButtons}
    `;

    actionsEl.querySelector("[data-block-song]").addEventListener("click", () => {
      closeBlockSheet();
      blockSong(song.id);
    });
    actionsEl.querySelectorAll("[data-block-artist]").forEach(btn => {
      btn.addEventListener("click", () => {
        closeBlockSheet();
        blockArtist(btn.dataset.blockArtist, btn.dataset.blockArtistName);
      });
    });

    document.getElementById("blockModalBackdrop").classList.remove("hidden");
  }

  function closeBlockSheet() {
    document.getElementById("blockModalBackdrop").classList.add("hidden");
  }

  // =========================================================
  // SMART MATCHMAKING WITH COOLDOWN
  // =========================================================
  function pairKey(a, b) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }

  function registerPairShown(a, b) {
    recentPairs.push(pairKey(a, b));
    if (recentPairs.length > 50) recentPairs.shift();
    recentTrackIds.push(a, b);
    if (recentTrackIds.length > 6) recentTrackIds.splice(0, recentTrackIds.length - 6);
  }

  function getPlayedPairSetAndCounts(uniqueIds) {
    const poolSet = new Set(uniqueIds);
    const playedPairs = new Set();
    const playedCounts = new Map();
    for (const id of uniqueIds) playedCounts.set(id, 0);

    for (const h of state.history) {
      if (!h || !h.aId || !h.bId || h.aId === h.bId) continue;
      const key = pairKey(h.aId, h.bId);
      if (playedPairs.has(key)) continue;
      playedPairs.add(key);
      if (poolSet.has(h.aId) && poolSet.has(h.bId)) {
        playedCounts.set(h.aId, (playedCounts.get(h.aId) || 0) + 1);
        playedCounts.set(h.bId, (playedCounts.get(h.bId) || 0) + 1);
      }
    }
    return { playedPairs, playedCounts };
  }

  function pickPair(forcedFirstId = null) {
    const uniqueIds = [...new Set(activePool)].filter(id => state.songs[id] && !isSongBlocked(state.songs[id]));
    if (uniqueIds.length < 2) return null;

    const { playedPairs, playedCounts } = getPlayedPairSetAndCounts(uniqueIds);
    const maxOpps = uniqueIds.length - 1;
    const eligibleIds = uniqueIds.filter(id => (playedCounts.get(id) || 0) < maxOpps);
    if (eligibleIds.length < 2) return null;

    const mode = document.getElementById("matchModeSelect").value;
    const recentPairSet = new Set(recentPairs);
    const recentTrackSet = new Set(eligibleIds.length >= 6 ? recentTrackIds.slice(-4) : []);

    let poolForFirst = eligibleIds.filter(id => !recentTrackSet.has(id));
    if (poolForFirst.length < 2) poolForFirst = eligibleIds;

    const effectivePinnedId = pinnedSongId && state.songs[pinnedSongId] && !isSongBlocked(state.songs[pinnedSongId])
      ? pinnedSongId
      : null;

    const requestedFirstId = forcedFirstId && state.songs[forcedFirstId] && !isSongBlocked(state.songs[forcedFirstId])
      ? forcedFirstId
      : effectivePinnedId;

    let firstId = null;
    if (requestedFirstId) {
      if ((playedCounts.get(requestedFirstId) || 0) < maxOpps) {
        firstId = requestedFirstId;
      } else {
        const exhaustedName = state.songs[requestedFirstId]?.name || "This song";
        if (pinnedSongId === requestedFirstId) pinnedSongId = null;
        showStatus(`"${exhaustedName}" has already battled every song in this pool — switched to remaining unplayed matchups.`, false);
      }
    }

    if (!firstId) {
      if (mode === "random") {
        firstId = poolForFirst[Math.floor(Math.random() * poolForFirst.length)];
      } else if (mode === "discovery") {
        const unranked = poolForFirst.filter(id => state.songs[id].matches === 0);
        if (unranked.length > 0) {
          firstId = unranked[Math.floor(Math.random() * unranked.length)];
        } else {
          const sorted = [...poolForFirst].sort((a, b) => state.songs[a].matches - state.songs[b].matches);
          firstId = sorted[Math.floor(Math.random() * Math.min(5, sorted.length))];
        }
      } else if (mode === "championship") {
        const byElo = [...eligibleIds].sort((a, b) => state.songs[b].elo - state.songs[a].elo);
        const topCut = byElo.slice(0, Math.max(4, Math.ceil(byElo.length * 0.35)));
        const freshTop = topCut.filter(id => !recentTrackSet.has(id));
        const src = freshTop.length ? freshTop : topCut;
        firstId = src[Math.floor(Math.random() * src.length)];
      } else {
        // Smart mode: bias toward fewer matches with small jitter
        const sorted = [...poolForFirst].sort(
          (a, b) => (state.songs[a].matches - state.songs[b].matches) + (Math.random() - 0.5) * 1.4
        );
        firstId = sorted[Math.floor(Math.random() * Math.min(8, sorted.length))];
      }
    }

    const firstElo = state.songs[firstId].elo;
    const unplayedOpps = uniqueIds.filter(id => id !== firstId && !playedPairs.has(pairKey(firstId, id)));
    if (unplayedOpps.length === 0) return null;

    // Soft-avoid pairs already skipped/shown in this session unless all unplayed opponents were skipped
    const nonSkippedOpps = unplayedOpps.filter(id => !recentPairSet.has(pairKey(firstId, id)));
    const opponents = nonSkippedOpps.length > 0 ? nonSkippedOpps : unplayedOpps;

    let secondId;
    if (mode === "random") {
      secondId = opponents[Math.floor(Math.random() * opponents.length)];
    } else if (mode === "championship") {
      const byElo = [...opponents].sort((a, b) => state.songs[b].elo - state.songs[a].elo);
      const topOpp = byElo.slice(0, Math.min(6, byElo.length));
      secondId = topOpp[Math.floor(Math.random() * topOpp.length)];
    } else {
      // Smart & Discovery: pick close Elo opponent
      const byClose = [...opponents].sort(
        (a, b) => Math.abs(state.songs[a].elo - firstElo) - Math.abs(state.songs[b].elo - firstElo)
      );
      const slice = byClose.slice(0, Math.min(6, byClose.length));
      secondId = slice[Math.floor(Math.random() * slice.length)];
    }

    const keepFixedLeft = Boolean(firstId && (forcedFirstId === firstId || effectivePinnedId === firstId));
    const pair = keepFixedLeft ? [firstId, secondId] : (Math.random() < 0.5 ? [firstId, secondId] : [secondId, firstId]);
    registerPairShown(pair[0], pair[1]);
    return pair;
  }

  function renderCalibrationBanner() {
    const banner = document.getElementById("calibrationBanner");
    const textEl = document.getElementById("calibrationText");
    if (!banner || !textEl) return;
    if (battleMode !== "pool" || !pinnedSongId || !state.songs[pinnedSongId] || isSongBlocked(state.songs[pinnedSongId])) {
      banner.classList.add("hidden");
      return;
    }
    const song = state.songs[pinnedSongId];
    textEl.innerHTML = `Keeping <strong>${esc(song.name)}</strong> (${song.elo} Elo) fixed in slot 1`;
    banner.classList.remove("hidden");
  }

  function releasePinnedSong() {
    if (!pinnedSongId) return;
    const name = state.songs[pinnedSongId]?.name || "song";
    pinnedSongId = null;
    renderCalibrationBanner();
    renderArena();
    showStatus(`Released "${name}" — next match returns to normal rotation.`, false, true);
  }

  let h2hPrefetching = false;

  function nextMatch(forcedFirstId = null) {
    stopDemoAudio();
    if (battleMode === "h2h") {
      renderCalibrationBanner();
      if (!h2hState) {
        currentPair = null;
        document.getElementById("arenaContainer").classList.add("hidden");
        document.getElementById("h2hScoreboard").classList.add("hidden");
        document.getElementById("h2hSummaryCard").classList.add("hidden");
        return;
      }
      if (h2hState.idx >= h2hState.rounds.length) {
        if (canGrowH2hRounds(h2hState)) {
          loadMoreH2hEndlessThenAdvance();
          return;
        }
        h2hState.finished = true;
        currentPair = null;
        renderH2hSummary();
        return;
      }
      const round = h2hState.rounds[h2hState.idx];
      currentPair = [round.songAId, round.songBId];
      document.getElementById("arenaEmpty").classList.add("hidden");
      document.getElementById("h2hSummaryCard").classList.add("hidden");
      document.getElementById("h2hScoreboard").classList.remove("hidden");
      document.getElementById("arenaContainer").classList.remove("hidden");
      renderH2hScoreboard();
      renderArena();

      if (h2hState.rounds.length - h2hState.idx <= 3 && !h2hPrefetching && canGrowH2hRounds(h2hState)) {
        prefetchMoreH2hEndless();
      }
      return;
    }

    currentPair = pickPair(forcedFirstId);
    if (!currentPair) {
      pinnedSongId = null;
      renderCalibrationBanner();
      document.getElementById("arenaContainer").classList.add("hidden");
      const emptyEl = document.getElementById("arenaEmpty");
      const playableCount = [...new Set(activePool)].filter(id => state.songs[id] && !isSongBlocked(state.songs[id])).length;
      if (playableCount >= 2) {
        emptyEl.innerHTML = `
          <h2>All Matchups Completed!</h2>
          <p class="muted">Every unique pair across these ${playableCount} songs has already been battled (no repeats). Load another source or tap <strong>Options &rarr; + 50 Similar Songs</strong>.</p>
        `;
      } else {
        emptyEl.innerHTML = `
          <h2>Ready to battle?</h2>
          <p class="muted">Pick a playlist or Liked Songs above and tap <strong>Load</strong>.</p>
        `;
      }
      emptyEl.classList.remove("hidden");
      return;
    }
    document.getElementById("arenaEmpty").classList.add("hidden");
    document.getElementById("arenaContainer").classList.remove("hidden");
    renderCalibrationBanner();
    renderArena();
  }

  function skipCurrentMatch() {
    if (battleMode === "h2h" && h2hState && !h2hState.finished) {
      undoStack.push({
        pair: currentPair ? [...currentPair] : null,
        snapshot: JSON.stringify(state),
        h2hSnapshot: JSON.stringify(h2hState),
        wasSkip: true
      });
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      const round = h2hState.rounds[h2hState.idx];
      if (round) {
        round.scoreA = null;
        round.skipped = true;
        h2hState.idx += 1;
      }
      document.getElementById("undoBtn").disabled = undoStack.length === 0;
    }
    nextMatch();
  }

  function queueSongForBattle(songId) {
    const song = state.songs[songId];
    if (!song || isSongBlocked(song)) return;
    if (!activePool.includes(songId)) {
      activePool.push(songId);
    }
    if (activePool.length < 2) {
      const allIds = Object.keys(state.songs);
      for (const id of allIds) {
        if (!activePool.includes(id) && !isSongBlocked(state.songs[id])) activePool.push(id);
        if (activePool.length >= 20) break;
      }
    }
    pinnedSongId = songId;
    switchBattleMode("pool", { skipMatch: true });
    switchTab("battle");
    updatePoolMeta();
    nextMatch(songId);
    showStatus(`Calibrating "${song.name}" — stays fixed until you switch tabs or tap Release.`, false, true);
  }

  // =========================================================
  // ARTIST H2H MODE (TOP TRACKS BY POPULARITY)
  // =========================================================
  const DEMO_H2H_ARTISTS = [
    { id: "da_dp", name: "Daft Punk", tag: "Top Artist" },
    { id: "da_ti", name: "Tame Impala", tag: "Top Artist" },
    { id: "da_rh", name: "Radiohead", tag: "Top Artist" },
    { id: "da_fo", name: "Frank Ocean", tag: "Top Artist" },
    { id: "da_am", name: "Arctic Monkeys", tag: "Top Artist" }
  ];

  function updateH2hUiState() {
    const setupEl = document.getElementById("h2hSetupPanel");
    const boardEl = document.getElementById("h2hScoreboard");
    const summaryEl = document.getElementById("h2hSummaryCard");
    const arenaEl = document.getElementById("arenaContainer");
    const emptyEl = document.getElementById("arenaEmpty");

    if (battleMode !== "h2h") {
      setupEl.classList.add("hidden");
      boardEl.classList.add("hidden");
      summaryEl.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    if (!h2hState) {
      setupEl.classList.remove("hidden");
      boardEl.classList.add("hidden");
      summaryEl.classList.add("hidden");
      arenaEl.classList.add("hidden");
    } else if (h2hState.finished) {
      setupEl.classList.add("hidden");
      boardEl.classList.remove("hidden");
      arenaEl.classList.add("hidden");
      summaryEl.classList.remove("hidden");
    } else {
      setupEl.classList.add("hidden");
      boardEl.classList.remove("hidden");
      summaryEl.classList.add("hidden");
      arenaEl.classList.remove("hidden");
    }
  }

  function switchBattleMode(mode, { skipMatch = false } = {}) {
    battleMode = mode === "h2h" ? "h2h" : "pool";
    if (battleMode === "h2h") {
      pinnedSongId = null;
    }
    document.querySelectorAll(".subnav-btn[data-battle-mode]").forEach(btn => {
      const active = btn.dataset.battleMode === battleMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    const poolToolbar = document.getElementById("poolToolbar");
    poolToolbar.classList.toggle("hidden", battleMode === "h2h");
    document.getElementById("deltaToast").classList.remove("show");

    renderCalibrationBanner();
    updateH2hUiState();

    if (battleMode === "h2h") {
      populateH2hArtists();
      if (h2hState && h2hState.finished) renderH2hSummary();
      else if (h2hState && !skipMatch) nextMatch();
    } else if (!skipMatch) {
      updatePoolMeta();
      nextMatch();
    }
  }

  function renderH2hSelectOptions() {
    const selA = document.getElementById("h2hArtistASelect");
    const selB = document.getElementById("h2hArtistBSelect");
    const prevA = selA.value;
    const prevB = selB.value;

    if (h2hArtistsList.length === 0) {
      const emptyOpt = `<option value="">No top artists found yet</option>`;
      selA.innerHTML = emptyOpt;
      selB.innerHTML = emptyOpt;
      return;
    }

    const optsHtml = h2hArtistsList.map(a =>
      `<option value="${esc(a.id)}">${esc(a.name)}${a.tag ? ` (${esc(a.tag)})` : ""}</option>`
    ).join("");

    selA.innerHTML = optsHtml;
    selB.innerHTML = optsHtml;

    if (prevA && h2hArtistsList.some(a => a.id === prevA)) selA.value = prevA;
    else selA.value = h2hArtistsList[0].id;

    if (prevB && h2hArtistsList.some(a => a.id === prevB) && prevB !== selA.value) {
      selB.value = prevB;
    } else if (h2hArtistsList.length > 1) {
      const fallbackB = h2hArtistsList.find(a => a.id !== selA.value) || h2hArtistsList[1];
      selB.value = fallbackB.id;
    }
  }

  async function populateH2hArtists(forceReload = false) {
    if (h2hArtistsList.length > 0 && !forceReload) {
      renderH2hSelectOptions();
      return;
    }

    if (isDemoMode) {
      h2hArtistsList = DEMO_H2H_ARTISTS.filter(a => !isArtistBlocked(a.id));
      renderH2hSelectOptions();
      return;
    }

    const selA = document.getElementById("h2hArtistASelect");
    const selB = document.getElementById("h2hArtistBSelect");
    selA.innerHTML = `<option value="">Loading your Top Artists...</option>`;
    selB.innerHTML = `<option value="">Loading your Top Artists...</option>`;

    try {
      const boostMap = await getTopArtistBoostSet();
      const byName = new Map();

      const sortedTop = [...boostMap.values()].sort(
        (a, b) => b.boost - a.boost || a.name.localeCompare(b.name)
      );
      for (const a of sortedTop) {
        if (!a?.name || isArtistBlocked(a.id)) continue;
        const key = a.name.toLowerCase();
        if (byName.has(key)) continue;
        byName.set(key, {
          id: a.id || `top_${key}`,
          name: a.name,
          tag: a.boost >= 6 ? "Top Artist" : "Followed"
        });
      }

      // Supplement with artists already known in the user's library
      const libArtists = Object.values(state.artists)
        .filter(a => a?.name && !isArtistBlocked(a.id) && !String(a.id).startsWith("unknown"))
        .sort((a, b) => (b.ratedSongsCount || 0) - (a.ratedSongsCount || 0) || b.elo - a.elo);
      for (const a of libArtists) {
        const key = a.name.toLowerCase();
        if (byName.has(key)) continue;
        byName.set(key, { id: a.id, name: a.name, tag: "Library" });
        if (byName.size >= 60) break;
      }

      h2hArtistsList = [...byName.values()];
    } catch {
      h2hArtistsList = [];
    }

    renderH2hSelectOptions();
  }

  function pickRandomH2hPair() {
    if (h2hArtistsList.length < 2) {
      showStatus("Need at least 2 artists to randomize an H2H matchup.", true);
      return;
    }
    const i = Math.floor(Math.random() * h2hArtistsList.length);
    let j = Math.floor(Math.random() * (h2hArtistsList.length - 1));
    if (j >= i) j++;
    document.getElementById("h2hArtistASelect").value = h2hArtistsList[i].id;
    document.getElementById("h2hArtistBSelect").value = h2hArtistsList[j].id;
  }

  let h2hSeriesSeq = 0;

  function createH2hCursor(artist) {
    const rawId = artist.id ? String(artist.id) : "";
    const isSyntheticId = rawId.startsWith("lib_") || rawId.startsWith("top_") || rawId.startsWith("local_");
    return {
      id: rawId,
      name: artist.name,
      resolvedArtistId: isSyntheticId ? "" : rawId,
      stage: 0, // 0=top-tracks, 1=artist:"name" search, 2=unquoted search, 3=artist albums, 4=variant/library backfill
      offset: 0,
      albumOffset: 0,
      albumsQueue: [],
      albumsExhausted: false,
      exhausted: false,
      seenKeys: [],
      tracks: [],
      variantQueue: []
    };
  }

  function canGrowH2hRounds(h2h) {
    if (!h2h || !h2h.endless || h2h.finished || !h2h.cursorA || !h2h.cursorB) return false;
    const pairableBuffered = Math.min(h2h.cursorA.tracks.length, h2h.cursorB.tracks.length);
    if (pairableBuffered > h2h.rounds.length) return true;
    const canA = h2h.cursorA.tracks.length > h2h.rounds.length || !h2h.cursorA.exhausted;
    const canB = h2h.cursorB.tracks.length > h2h.rounds.length || !h2h.cursorB.exhausted;
    return canA && canB;
  }

  async function fetchNextH2hArtistTracks(cursor, targetMinLength) {
    if (!cursor || cursor.exhausted || cursor.tracks.length >= targetMinLength) return;

    const seen = new Set(cursor.seenKeys || []);
    const variantSeen = new Set((cursor.variantQueue || []).map(v => v.titleKey));
    const normName = s => String(s || "").trim().toLowerCase();
    const targetName = normName(cursor.name);

    const pushCleanTracks = (rawTracks, fallbackAlbumMeta = null) => {
      const sortedRaw = rawTracks.some(t => typeof t?.popularity === "number")
        ? [...rawTracks].sort((a, b) => (b?.popularity ?? -1) - (a?.popularity ?? -1))
        : rawTracks;

      let added = 0;
      for (const rawTrack of sortedRaw) {
        if (!rawTrack || !rawTrack.id || (rawTrack.type && rawTrack.type !== "track")) continue;
        const t = (!rawTrack.album && fallbackAlbumMeta)
          ? { ...rawTrack, type: "track", album: fallbackAlbumMeta }
          : { ...rawTrack, type: "track" };

        const artistIds = (t.artists || []).map(a => a.id).filter(Boolean);
        const matchesArtist =
          (cursor.resolvedArtistId && artistIds.includes(cursor.resolvedArtistId)) ||
          (cursor.id && artistIds.includes(cursor.id)) ||
          (t.artists || []).some(a => normName(a.name) === targetName);
        if (!matchesArtist) continue;
        if (isSongBlocked({ id: t.id, artistIds, primaryArtistId: artistIds[0] })) continue;

        const titleKey = normalizeTitleKey(t.name) || t.id;
        if (seen.has(t.id) || seen.has(titleKey)) continue;

        if (isNoisyTrackVariant(t.name)) {
          if (!variantSeen.has(titleKey)) {
            const vId = ensureTrackInState(t);
            if (vId) {
              variantSeen.add(titleKey);
              cursor.variantQueue.push({ songId: vId, titleKey });
            }
          }
          continue;
        }

        seen.add(t.id);
        seen.add(titleKey);
        const songId = ensureTrackInState(t);
        if (songId) {
          cursor.tracks.push(songId);
          added += 1;
        }
      }
      cursor.seenKeys = Array.from(seen);
      return added;
    };

    if (isDemoMode) {
      const demoTracks = (DEMO_H2H_CATALOG[cursor.id] || []).map(t => ({ ...t, type: "track", isDemo: true }));
      pushCleanTracks(demoTracks);
      cursor.exhausted = true;
      return;
    }

    // Stage 0: Try /artists/{id}/top-tracks once when available
    if (cursor.stage === 0) {
      if (cursor.resolvedArtistId) {
        try {
          const data = await spotifyFetch(`https://api.spotify.com/v1/artists/${encodeURIComponent(cursor.resolvedArtistId)}/top-tracks?market=from_token`);
          pushCleanTracks(data.tracks || []);
        } catch {
          // Removed on 2026 Development-Mode apps; continue seamlessly to Search + Discography
        }
      }
      cursor.stage = 1;
      cursor.offset = 0;
    }

    // Stage 1: Paged Search with artist:"name" (follows data.tracks.next, never aborts on items.length < 10)
    if (cursor.stage === 1) {
      let dryPages = 0;
      while (cursor.tracks.length < targetMinLength && cursor.offset < 250 && dryPages < 7) {
        const q = encodeURIComponent(`artist:"${cursor.name}"`);
        const data = await spotifyFetch(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=10&offset=${cursor.offset}`);
        const page = data.tracks || {};
        const items = page.items || [];
        cursor.offset += 10;

        if (items.length === 0) {
          cursor.stage = 2;
          cursor.offset = 0;
          break;
        }

        const added = pushCleanTracks(items);
        if (added === 0) dryPages += 1;
        else dryPages = 0;

        if (!page.next || cursor.offset >= 250 || dryPages >= 7) {
          cursor.stage = 2;
          cursor.offset = 0;
          break;
        }
      }
    }

    // Stage 2: Unquoted Search (catches accented/punctuated/collab names missed by artist:"..." quotes)
    if (cursor.stage === 2 && cursor.tracks.length < targetMinLength) {
      let dryPages = 0;
      while (cursor.tracks.length < targetMinLength && cursor.offset < 150 && dryPages < 5) {
        const q = encodeURIComponent(cursor.name);
        const data = await spotifyFetch(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=10&offset=${cursor.offset}`);
        const page = data.tracks || {};
        const items = page.items || [];
        cursor.offset += 10;

        if (items.length === 0) {
          cursor.stage = 3;
          break;
        }

        const added = pushCleanTracks(items);
        if (added === 0) dryPages += 1;
        else dryPages = 0;

        if (!page.next || cursor.offset >= 150 || dryPages >= 5) {
          cursor.stage = 3;
          break;
        }
      }
    }

    // Stage 3: Artist Albums & Singles (/artists/{id}/albums + /albums/{id}/tracks)
    if (cursor.stage === 3 && cursor.tracks.length < targetMinLength) {
      if (!cursor.resolvedArtistId) {
        try {
          const q = encodeURIComponent(cursor.name);
          const aData = await spotifyFetch(`https://api.spotify.com/v1/search?q=${q}&type=artist&limit=5`);
          const exact = (aData.artists?.items || []).find(a => normName(a.name) === targetName) || aData.artists?.items?.[0];
          if (exact?.id) cursor.resolvedArtistId = exact.id;
        } catch {
          // Ignore resolution failure
        }
      }

      if (!cursor.resolvedArtistId) {
        cursor.stage = 4;
      } else {
        let albumReads = 0;
        while (cursor.tracks.length < targetMinLength && albumReads < 12) {
          if (cursor.albumsQueue.length === 0 && !cursor.albumsExhausted) {
            try {
              const albData = await spotifyFetch(
                `https://api.spotify.com/v1/artists/${encodeURIComponent(cursor.resolvedArtistId)}/albums?include_groups=album,single&limit=10&offset=${cursor.albumOffset}`
              );
              const items = albData.items || [];
              cursor.albumOffset += 10;
              for (const alb of items) {
                if (alb?.id) {
                  cursor.albumsQueue.push({
                    id: alb.id,
                    name: alb.name || "Single / Album",
                    images: alb.images || [],
                    external_urls: alb.external_urls
                  });
                }
              }
              if (!albData.next || items.length === 0 || cursor.albumOffset >= 100) {
                cursor.albumsExhausted = true;
              }
            } catch {
              cursor.albumsExhausted = true;
            }
          }

          if (cursor.albumsQueue.length === 0) {
            cursor.stage = 4;
            break;
          }

          const nextAlb = cursor.albumsQueue.shift();
          albumReads += 1;
          try {
            const trData = await spotifyFetch(`https://api.spotify.com/v1/albums/${encodeURIComponent(nextAlb.id)}/tracks?limit=50`);
            pushCleanTracks(trData.items || [], nextAlb);
          } catch {
            // Skip inaccessible album
          }
        }
      }
    }

    // Stage 4: Library & saved variant backfill when clean studio catalog is exhausted
    if (cursor.stage === 4 && cursor.tracks.length < targetMinLength) {
      const libMatches = Object.values(state.songs)
        .filter(s => {
          if (!s || isSongBlocked(s)) return false;
          const ids = s.artistIds || [];
          const hasId = (cursor.resolvedArtistId && ids.includes(cursor.resolvedArtistId)) || (cursor.id && ids.includes(cursor.id));
          const hasName = String(s.artistNames || "").split(",").some(n => normName(n) === targetName);
          return hasId || hasName;
        })
        .sort((a, b) => (b.elo - a.elo) || (b.matches - a.matches));

      for (const s of libMatches) {
        const titleKey = normalizeTitleKey(s.name) || s.id;
        if (seen.has(s.id) || seen.has(titleKey)) continue;
        seen.add(s.id);
        seen.add(titleKey);
        cursor.tracks.push(s.id);
        if (cursor.tracks.length >= targetMinLength) break;
      }

      while (cursor.tracks.length < targetMinLength && cursor.variantQueue.length > 0) {
        const v = cursor.variantQueue.shift();
        if (seen.has(v.songId) || seen.has(v.titleKey)) continue;
        seen.add(v.songId);
        seen.add(v.titleKey);
        cursor.tracks.push(v.songId);
      }

      cursor.seenKeys = Array.from(seen);
      if (cursor.variantQueue.length === 0) {
        cursor.exhausted = true;
      }
    }
  }

  async function appendH2hRounds(targetTotalRounds, expectedSeriesId) {
    if (!h2hState || h2hState.seriesId !== expectedSeriesId) return 0;
    const { cursorA, cursorB } = h2hState;
    for (let attempt = 0; attempt < 4; attempt++) {
      await Promise.all([
        fetchNextH2hArtistTracks(cursorA, targetTotalRounds),
        fetchNextH2hArtistTracks(cursorB, targetTotalRounds)
      ]);
      if (!h2hState || h2hState.seriesId !== expectedSeriesId || h2hState.finished) return 0;
      const buffered = Math.min(cursorA.tracks.length, cursorB.tracks.length);
      if (buffered >= targetTotalRounds || (cursorA.tracks.length <= h2hState.rounds.length && cursorA.exhausted) || (cursorB.tracks.length <= h2hState.rounds.length && cursorB.exhausted)) {
        break;
      }
      if (buffered > h2hState.rounds.length) break;
    }

    if (!h2hState || h2hState.seriesId !== expectedSeriesId || h2hState.finished) return 0;
    const maxAvail = h2hState.endless
      ? Math.min(cursorA.tracks.length, cursorB.tracks.length)
      : Math.min(cursorA.tracks.length, cursorB.tracks.length, targetTotalRounds);
    let added = 0;
    for (let i = h2hState.rounds.length; i < maxAvail; i++) {
      h2hState.rounds.push({
        roundNum: i + 1,
        rankA: i + 1,
        rankB: i + 1,
        songAId: cursorA.tracks[i],
        songBId: cursorB.tracks[i],
        scoreA: null,
        skipped: false
      });
      added += 1;
    }
    return added;
  }

  async function prefetchMoreH2hEndless() {
    if (!h2hState || !h2hState.endless || h2hState.finished || h2hPrefetching) return;
    const runSeriesId = h2hState.seriesId;
    h2hPrefetching = true;
    try {
      await appendH2hRounds(h2hState.rounds.length + 10, runSeriesId);
    } catch {
      // Quietly handle transient prefetch error; explicit advance will retry or finish
    } finally {
      h2hPrefetching = false;
    }
  }

  async function loadMoreH2hEndlessThenAdvance() {
    if (!h2hState || !h2hState.endless || h2hPrefetching) return;
    const runSeriesId = h2hState.seriesId;
    h2hPrefetching = true;
    showStatus("Loading next descending top songs...");
    try {
      await appendH2hRounds(h2hState.rounds.length + 10, runSeriesId);
      hideStatus();
    } catch (err) {
      showStatus(`Reached end of available catalog (${err.message}).`, false);
      if (h2hState && h2hState.seriesId === runSeriesId) {
        h2hState.cursorA.exhausted = true;
        h2hState.cursorB.exhausted = true;
      }
    } finally {
      h2hPrefetching = false;
    }

    if (!h2hState || h2hState.seriesId !== runSeriesId || battleMode !== "h2h") return;
    if (h2hState.idx >= h2hState.rounds.length) {
      h2hState.finished = true;
      currentPair = null;
      saveState();
      renderH2hSummary();
    } else {
      saveState();
      nextMatch();
    }
  }

  function finishH2hEndlessSeries() {
    if (!h2hState || h2hState.finished) return;
    h2hState.rounds = h2hState.rounds.slice(0, h2hState.idx);
    h2hState.finished = true;
    currentPair = null;
    saveState();
    renderH2hSummary();
  }

  async function startH2hSeries() {
    const idA = document.getElementById("h2hArtistASelect").value;
    const idB = document.getElementById("h2hArtistBSelect").value;
    if (!idA || !idB) {
      showStatus("Select two artists first.", true);
      return;
    }
    if (idA === idB) {
      showStatus("Pick two different artists to go head-to-head.", true);
      return;
    }

    const artistA = h2hArtistsList.find(a => a.id === idA);
    const artistB = h2hArtistsList.find(a => a.id === idB);
    if (!artistA || !artistB) {
      showStatus("Could not resolve selected artists.", true);
      return;
    }

    const roundsRaw = document.getElementById("h2hRoundsSelect").value;
    const isEndless = roundsRaw === "endless";
    const initialTarget = isEndless ? 12 : (parseInt(roundsRaw, 10) || 10);
    const startBtn = document.getElementById("startH2hBtn");
    startBtn.disabled = true;
    showStatus(`Loading top hits for ${artistA.name} vs ${artistB.name}...`);

    const runSeriesId = ++h2hSeriesSeq;
    h2hPrefetching = false;

    try {
      const cursorA = createH2hCursor(artistA);
      const cursorB = createH2hCursor(artistB);
      for (let attempt = 0; attempt < 4; attempt++) {
        await Promise.all([
          fetchNextH2hArtistTracks(cursorA, initialTarget),
          fetchNextH2hArtistTracks(cursorB, initialTarget)
        ]);
        const ready = Math.min(cursorA.tracks.length, cursorB.tracks.length);
        if (ready >= initialTarget || (cursorA.exhausted && cursorA.tracks.length <= ready) || (cursorB.exhausted && cursorB.tracks.length <= ready)) {
          break;
        }
      }

      const count = isEndless
        ? Math.min(cursorA.tracks.length, cursorB.tracks.length)
        : Math.min(cursorA.tracks.length, cursorB.tracks.length, initialTarget);
      if (count < 1) {
        showStatus("Could not find enough playable hits for one of the selected artists.", true);
        return;
      }

      const rounds = [];
      for (let i = 0; i < count; i++) {
        rounds.push({
          roundNum: i + 1,
          rankA: i + 1,
          rankB: i + 1,
          songAId: cursorA.tracks[i],
          songBId: cursorB.tracks[i],
          scoreA: null,
          skipped: false
        });
      }

      h2hState = {
        seriesId: runSeriesId,
        endless: isEndless,
        cursorA,
        cursorB,
        artistAId: artistA.id,
        artistAName: artistA.name,
        artistBId: artistB.id,
        artistBName: artistB.name,
        rounds,
        idx: 0,
        scoreA: 0,
        scoreB: 0,
        ties: 0,
        finished: false
      };

      undoStack = [];
      document.getElementById("undoBtn").disabled = true;
      saveState();
      hideStatus();
      updateH2hUiState();
      nextMatch();
    } catch (err) {
      showStatus(`Failed to start H2H: ${err.message}`, true);
    } finally {
      startBtn.disabled = false;
    }
  }

  function renderH2hScoreboard() {
    if (!h2hState) return;
    document.getElementById("h2hScoreNameA").textContent = h2hState.artistAName;
    document.getElementById("h2hScoreNameB").textContent = h2hState.artistBName;
    document.getElementById("h2hScoreA").textContent = h2hState.scoreA;
    document.getElementById("h2hScoreB").textContent = h2hState.scoreB;

    const finishBtn = document.getElementById("h2hFinishBtn");
    const labelEl = document.getElementById("h2hRoundLabel");
    if (h2hState.finished) {
      if (finishBtn) finishBtn.classList.add("hidden");
      labelEl.textContent = `Final · ${h2hState.rounds.length} Rounds${h2hState.ties ? ` (${h2hState.ties} tied)` : ""}`;
    } else {
      const r = h2hState.rounds[h2hState.idx];
      if (h2hState.endless) {
        if (finishBtn) finishBtn.classList.remove("hidden");
        labelEl.textContent = `Endless · Round ${r.roundNum} · #${r.rankA} Most Played vs #${r.rankB} Most Played`;
      } else {
        if (finishBtn) finishBtn.classList.add("hidden");
        labelEl.textContent = `Round ${r.roundNum} of ${h2hState.rounds.length} · #${r.rankA} Most Played vs #${r.rankB} Most Played`;
      }
    }
  }

  function renderH2hSummary() {
    if (!h2hState) return;
    updateH2hUiState();
    renderH2hScoreboard();

    let bannerTitle;
    if (h2hState.scoreA > h2hState.scoreB) {
      bannerTitle = `🏆 ${esc(h2hState.artistAName)} wins ${h2hState.scoreA}–${h2hState.scoreB}`;
    } else if (h2hState.scoreB > h2hState.scoreA) {
      bannerTitle = `🏆 ${esc(h2hState.artistBName)} wins ${h2hState.scoreB}–${h2hState.scoreA}`;
    } else {
      bannerTitle = `🤝 Draw: ${h2hState.scoreA}–${h2hState.scoreB}`;
    }

    const roundsHtml = h2hState.rounds.length
      ? h2hState.rounds.map(r => {
          const sA = state.songs[r.songAId];
          const sB = state.songs[r.songBId];
          const clsA = r.scoreA === 1 ? "won" : "";
          const clsB = r.scoreA === 0 ? "won" : "";
          const mid = r.skipped ? "Skip" : (r.scoreA === 0.5 ? "Tie" : (r.scoreA === 1 ? "◀" : "▶"));
          return `
            <div class="h2h-round-item">
              <span class="mono muted">#${r.rankA}</span>
              <span class="h2h-round-song ${clsA}" title="${esc(sA?.name || "")}">${esc(sA?.name || "—")}</span>
              <span class="mono small muted">${mid}</span>
              <span class="h2h-round-song right ${clsB}" title="${esc(sB?.name || "")}">${esc(sB?.name || "—")}</span>
            </div>
          `;
        }).join("")
      : `<p class="small muted">No rounds completed yet.</p>`;

    const summaryEl = document.getElementById("h2hSummaryCard");
    summaryEl.innerHTML = `
      <div class="h2h-winner-banner">
        <h2>${bannerTitle}</h2>
        <p class="small muted">${h2hState.rounds.length} top hits compared${h2hState.endless ? " (Endless Descending)" : ""} · Every vote also updated global Elo</p>
      </div>
      <div class="h2h-rounds-list">${roundsHtml}</div>
      <div class="flex-between" style="gap:8px;">
        <button id="h2hRematchBtn" class="btn btn-primary" type="button">Rematch</button>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="h2hNewArtistsBtn" class="btn btn-secondary" type="button">Change Artists</button>
          <button id="h2hToPoolBtn" class="btn btn-ghost" type="button">Song Pool</button>
        </div>
      </div>
    `;

    document.getElementById("h2hRematchBtn").addEventListener("click", startH2hSeries);
    document.getElementById("h2hNewArtistsBtn").addEventListener("click", () => {
      h2hState = null;
      currentPair = null;
      updateH2hUiState();
    });
    document.getElementById("h2hToPoolBtn").addEventListener("click", () => switchBattleMode("pool"));
  }

  // =========================================================
  // SPOTIFY OAUTH 2.0 PKCE
  // =========================================================
  function getAuth() {
    try { return JSON.parse(localStorage.getItem(LS_AUTH) || "{}"); }
    catch { return {}; }
  }

  function saveAuth(patch) {
    localStorage.setItem(LS_AUTH, JSON.stringify({ ...getAuth(), ...patch }));
  }

  function randomString(len = 64) {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    return Array.from(arr, x => chars[x % chars.length]).join("");
  }

  async function sha256Base64Url(plain) {
    const data = new TextEncoder().encode(plain);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }

  async function startLogin() {
    const rawId = document.getElementById("clientIdInput").value.trim() || DEFAULT_CLIENT_ID;
    if (!rawId) {
      showStatus("Please paste your Spotify Client ID first.", true);
      document.getElementById("clientIdInput").focus();
      return;
    }
    if (!/^[a-f0-9]{32}$/i.test(rawId)) {
      showStatus("That doesn't look like a valid 32-character Spotify Client ID. Double-check the Developer Dashboard.", true);
      return;
    }

    const wantWrite = document.getElementById("allowPlaylistWrite").checked;
    const scopes = wantWrite ? [...BASE_SCOPES, WRITE_SCOPE] : BASE_SCOPES;

    const verifier = randomString(64);
    const challenge = await sha256Base64Url(verifier);
    const oauthState = randomString(24);

    saveAuth({ clientId: rawId, verifier, oauthState, hasWriteScope: wantWrite });

    const params = new URLSearchParams({
      client_id: rawId,
      response_type: "code",
      redirect_uri: REDIRECT_URI,
      scope: scopes.join(" "),
      state: oauthState,
      code_challenge_method: "S256",
      code_challenge: challenge
    });
    window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
  }

  async function handleCallbackIfPresent() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const returnedState = params.get("state");
    const err = params.get("error");

    if (err) {
      showStatus(`Spotify authorization declined or failed: ${err}`, true);
      window.history.replaceState({}, document.title, REDIRECT_URI);
      return false;
    }
    if (!code) return false;

    const auth = getAuth();
    if (!returnedState || returnedState !== auth.oauthState) {
      showStatus("OAuth state mismatch. Please click Connect with Spotify again.", true);
      window.history.replaceState({}, document.title, REDIRECT_URI);
      return false;
    }

    const body = new URLSearchParams({
      client_id: auth.clientId,
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: auth.verifier
    });

    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });
    const data = await res.json();
    window.history.replaceState({}, document.title, REDIRECT_URI);

    if (!res.ok) {
      showStatus(`Token exchange failed: ${data.error_description || data.error}`, true);
      return false;
    }

    saveAuth({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (data.expires_in - 60) * 1000,
      verifier: null,
      oauthState: null
    });
    return true;
  }

  async function refreshAccessToken() {
    const auth = getAuth();
    if (!auth.refreshToken || !auth.clientId) return null;

    const body = new URLSearchParams({
      client_id: auth.clientId,
      grant_type: "refresh_token",
      refresh_token: auth.refreshToken
    });
    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });
    const data = await res.json();
    if (!res.ok) return null;

    saveAuth({
      accessToken: data.access_token,
      refreshToken: data.refresh_token || auth.refreshToken,
      expiresAt: Date.now() + (data.expires_in - 60) * 1000
    });
    return data.access_token;
  }

  async function getValidToken() {
    const auth = getAuth();
    if (!auth.accessToken) return null;
    if (Date.now() < (auth.expiresAt || 0)) return auth.accessToken;
    return refreshAccessToken();
  }

  async function spotifyFetch(url, options = {}, attempt = 0) {
    let token = await getValidToken();
    if (!token) throw new Error("Your Spotify session expired. Please log out and reconnect.");

    const res = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });

    if (res.status === 401 && attempt === 0) {
      token = await refreshAccessToken();
      if (token) return spotifyFetch(url, options, 1);
      throw new Error("Unauthorized (401). Please log out and reconnect Spotify.");
    }

    if (res.status === 429 && attempt < 3) {
      const waitSec = Math.min(15, parseInt(res.headers.get("Retry-After") || "2", 10) + 1);
      showStatus(`Spotify rate limit hit — retrying in ${waitSec}s...`);
      await new Promise(r => setTimeout(r, waitSec * 1000));
      return spotifyFetch(url, options, attempt + 1);
    }

    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Spotify API (${res.status}): ${msg.slice(0, 160)}`);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  // =========================================================
  // DATA LOADERS (REAL SPOTIFY & DEMO)
  // =========================================================
  let userPlaylistsCache = [];

  async function loadUserAndPlaylists() {
    const me = await spotifyFetch("https://api.spotify.com/v1/me");
    currentUser = me;
    document.getElementById("userLabel").textContent = me.display_name || me.id;

    const select = document.getElementById("sourceSelect");
    select.innerHTML = `
      <option value="__all_history__">All History (As Far Back)</option>
      <option value="__saved_albums__">Saved Albums</option>
      <option value="__all_playlists__">All My Playlists (Combined)</option>
      <option value="__liked__">Liked Songs</option>
      <option value="__recently_played__">Recently Played (Last 50)</option>
      <option value="__top_short__">Top Tracks (Last 4 Weeks)</option>
      <option value="__top_medium__">Top Tracks (Last 6 Months)</option>
      <option value="__top_long__">Top Tracks (All Time)</option>
    `;

    userPlaylistsCache = [];
    let url = "https://api.spotify.com/v1/me/playlists?limit=50";
    let pages = 0;
    while (url && pages < 4) {
      const data = await spotifyFetch(url);
      for (const pl of data.items || []) {
        if (!pl) continue;
        userPlaylistsCache.push({
          id: pl.id,
          name: pl.name,
          ownerId: pl.owner?.id || ""
        });
        const total = pl.items?.total ?? pl.tracks?.total ?? "?";
        const opt = document.createElement("option");
        opt.value = pl.id;
        opt.textContent = `${pl.name} (${total})`;
        select.appendChild(opt);
      }
      url = data.next;
      pages++;
    }
  }

  function populateDemoSources() {
    const select = document.getElementById("sourceSelect");
    select.innerHTML = Object.entries(DEMO_POOLS)
      .map(([val, label]) => `<option value="${val}">${esc(label)}</option>`)
      .join("");
  }

  async function fetchPlaylistTracksById(playlistId) {
    const tracks = [];
    let endpoint = `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/items?limit=50`;
    let pages = 0;

    while (endpoint && tracks.length < MAX_TRACKS_PER_LOAD && pages < 10) {
      let data;
      try {
        data = await spotifyFetch(endpoint);
      } catch (err) {
        if (pages === 0 && endpoint.includes("/items")) {
          endpoint = `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/tracks?limit=50`;
          data = await spotifyFetch(endpoint);
        } else {
          throw err;
        }
      }

      for (const entry of data.items || []) {
        if (!entry || entry.is_local) continue;
        const t = entry.item || entry.track;
        if (t && t.type === "track" && t.id) tracks.push(t);
      }
      showStatus(`Loading playlist tracks... (${tracks.length} found)`);
      endpoint = data.next;
      pages++;
    }
    return tracks;
  }

  function ingestTracksIntoPool(tracks, append) {
    const incoming = [];
    let skippedBlocked = 0;
    for (const t of tracks) {
      const id = ensureTrackInState(t);
      if (!id) continue;
      if (isSongBlocked(state.songs[id])) {
        skippedBlocked++;
        continue;
      }
      incoming.push(id);
    }

    if (append && activePool.length > 0) {
      const before = activePool.length;
      activePool = [...new Set([...activePool, ...incoming])];
      const added = activePool.length - before;
      saveState();
      updatePoolMeta();
      showStatus(`Merged ${added} new tracks into pool (${activePool.length} total).`, false, true);
      if (!currentPair && activePool.length >= 2) nextMatch();
      return;
    }

    activePool = [...new Set(incoming)];
    pinnedSongId = null;
    recentPairs = [];
    recentTrackIds = [];
    saveState();

    if (activePool.length < 2) {
      showStatus("Fewer than 2 playable tracks found in this source.", true);
      return;
    }

    hideStatus();
    updatePoolMeta();
    nextMatch();
  }

  async function fetchLikedTracks(maxTracks = MAX_TRACKS_PER_LOAD, label = "Liked Songs") {
    const out = [];
    let url = "https://api.spotify.com/v1/me/tracks?limit=50";
    let pages = 0;
    const maxPages = Math.ceil(maxTracks / 50);
    while (url && out.length < maxTracks && pages < maxPages) {
      const data = await spotifyFetch(url);
      for (const entry of data.items || []) {
        if (entry?.track?.id) out.push(entry.track);
      }
      showStatus(`Loading ${label}... (${out.length} tracks)`);
      url = data.next;
      pages++;
    }
    return out;
  }

  async function fetchSavedAlbumTracks(maxAlbums = 200, label = "Saved Albums") {
    const out = [];
    let url = "https://api.spotify.com/v1/me/albums?limit=50";
    let pages = 0;
    const maxPages = Math.ceil(maxAlbums / 50);
    while (url && pages < maxPages) {
      const data = await spotifyFetch(url);
      for (const entry of data.items || []) {
        const album = entry?.album;
        if (!album || !album.tracks?.items) continue;
        const albumMeta = {
          id: album.id,
          name: album.name,
          images: album.images || [],
          external_urls: album.external_urls
        };
        for (const t of album.tracks.items) {
          if (!t?.id) continue;
          out.push({
            ...t,
            type: "track",
            album: t.album || albumMeta
          });
        }
      }
      showStatus(`Loading ${label}... (${out.length} tracks)`);
      url = data.next;
      pages++;
    }
    return out;
  }

  async function fetchAllUserPlaylistTracks(maxPlaylists = 25) {
    const playlists = userPlaylistsCache.slice(0, maxPlaylists);
    const combined = [];
    const seen = new Set();

    for (let i = 0; i < playlists.length; i++) {
      const pl = playlists[i];
      showStatus(`Scanning playlist ${i + 1}/${playlists.length}: ${pl.name} (${combined.length} tracks)...`);
      try {
        const items = await fetchPlaylistTracksById(pl.id);
        for (const t of items) {
          if (t?.id && !seen.has(t.id)) {
            seen.add(t.id);
            combined.push(t);
          }
        }
      } catch {
        // Skip playlists blocked on Personal apps (e.g. Spotify-owned)
      }
    }
    return combined;
  }

  async function fetchRecentlyPlayedTracks() {
    const data = await spotifyFetch("https://api.spotify.com/v1/me/player/recently-played?limit=50");
    return (data.items || []).map(entry => entry?.track).filter(t => t?.id);
  }

  async function fetchAllListeningHistory() {
    const combined = [];
    const seen = new Set();
    const notes = [];

    const pushUnique = arr => {
      let added = 0;
      for (const t of arr) {
        if (t?.id && !seen.has(t.id)) {
          seen.add(t.id);
          combined.push(t);
          added++;
        }
      }
      return added;
    };

    // 1. Top Tracks across all 3 time windows (long_term reaches back years)
    for (const [range, label] of [
      ["long_term", "All-Time Top"],
      ["medium_term", "6-Month Top"],
      ["short_term", "4-Week Top"]
    ]) {
      try {
        showStatus(`Scanning history: ${label}... (${combined.length} unique)`);
        const data = await spotifyFetch(`https://api.spotify.com/v1/me/top/tracks?limit=50&time_range=${range}`);
        const added = pushUnique(data.items || []);
        if (added) notes.push(`${label} +${added}`);
      } catch {
        // Continue gathering from remaining sources
      }
    }

    // 2. Recently Played (last 50 tracks; requires user-read-recently-played scope)
    let needsReconnectForRecent = false;
    try {
      showStatus(`Scanning history: Recently Played... (${combined.length} unique)`);
      const recent = await fetchRecentlyPlayedTracks();
      const added = pushUnique(recent);
      if (added) notes.push(`Recent +${added}`);
    } catch {
      needsReconnectForRecent = true;
    }

    // 3. Liked Songs (paginated as far back as possible, up to MAX_HISTORY_LIKED_TRACKS)
    try {
      const liked = await fetchLikedTracks(MAX_HISTORY_LIKED_TRACKS, "All History · Liked Songs");
      const added = pushUnique(liked);
      if (added) notes.push(`Liked +${added}`);
    } catch {
      // Keep whatever was already collected
    }

    // 4. Saved Albums (hidden library footprint beyond playlists)
    try {
      const albumTracks = await fetchSavedAlbumTracks(150, "All History · Saved Albums");
      const added = pushUnique(albumTracks);
      if (added) notes.push(`Albums +${added}`);
    } catch {
      // Keep whatever was already collected
    }

    return { tracks: combined, notes, needsReconnectForRecent };
  }

  async function loadSelectedPool(append = false) {
    const source = document.getElementById("sourceSelect").value;

    if (isDemoMode) {
      const subset = source === "__demo_all_history__"
        ? [...DEMO_TRACKS, ...DEMO_BONUS_TRACKS]
        : source === "__demo_saved_albums__"
          ? DEMO_TRACKS.filter(t => ["dal_ram", "dal_disc", "dal_inrain", "dal_curr", "dal_rum", "dal_blonde"].includes(t.album.id))
          : source === "__demo_electronic__"
            ? DEMO_TRACKS.filter(t => t.pool === "electronic")
            : source === "__demo_indie__"
              ? DEMO_TRACKS.filter(t => t.pool === "indie")
              : DEMO_TRACKS;
      const tracks = subset.map(t => ({ ...t, isDemo: true, type: "track" }));
      ingestTracksIntoPool(tracks, append);
      return;
    }

    showStatus("Loading tracks from Spotify...");
    const tracks = [];

    try {
      if (source === "__all_history__") {
        const result = await fetchAllListeningHistory();
        if (result.tracks.length === 0) {
          showStatus("No listening history tracks could be loaded from Spotify.", true);
          return;
        }
        ingestTracksIntoPool(result.tracks, append);
        const summary = result.notes.length ? ` (${result.notes.join(", ")})` : "";
        const hint = result.needsReconnectForRecent ? " Log out & reconnect to include Recently Played." : "";
        showStatus(`Loaded ${activePool.length} songs from your history${summary}.${hint}`, false, true);
        return;
      } else if (source === "__saved_albums__") {
        const albumTracks = await fetchSavedAlbumTracks(250, "Saved Albums");
        tracks.push(...albumTracks);
      } else if (source === "__all_playlists__") {
        const plTracks = await fetchAllUserPlaylistTracks(25);
        tracks.push(...plTracks);
      } else if (source === "__recently_played__") {
        const recent = await fetchRecentlyPlayedTracks();
        tracks.push(...recent);
      } else if (source === "__liked__") {
        const liked = await fetchLikedTracks(MAX_TRACKS_PER_LOAD, "Liked Songs");
        tracks.push(...liked);
      } else if (source.startsWith("__top_")) {
        const range = source.replace("__top_", "").replace("__", "") + "_term";
        const data = await spotifyFetch(`https://api.spotify.com/v1/me/top/tracks?limit=50&time_range=${range}`);
        tracks.push(...(data.items || []));
      } else {
        const plTracks = await fetchPlaylistTracksById(source);
        tracks.push(...plTracks);
      }

      ingestTracksIntoPool(tracks, append);
    } catch (err) {
      showStatus(
        `${err.message} — Tip: Spotify-owned algorithmic playlists return 403/404 on Personal apps; use your own playlists or Liked Songs.`,
        true
      );
    }
  }

  function parsePlaylistId(raw) {
    const trimmed = raw.trim();
    const urlMatch = trimmed.match(/playlist\/([A-Za-z0-9]+)/);
    if (urlMatch) return urlMatch[1];
    const uriMatch = trimmed.match(/spotify:playlist:([A-Za-z0-9]+)/);
    if (uriMatch) return uriMatch[1];
    if (/^[A-Za-z0-9]{15,30}$/.test(trimmed)) return trimmed;
    return null;
  }

  async function loadCustomPlaylist() {
    const raw = document.getElementById("customPlaylistInput").value;
    if (isDemoMode) {
      showStatus("Custom Spotify playlist URLs require connecting your Spotify account.", true);
      return;
    }
    const id = parsePlaylistId(raw);
    if (!id) {
      showStatus("Could not parse a Spotify playlist ID from that link.", true);
      return;
    }
    try {
      showStatus("Loading custom playlist...");
      const tracks = await fetchPlaylistTracksById(id);
      ingestTracksIntoPool(tracks, false);
      document.getElementById("customPlaylistInput").value = "";
    } catch (err) {
      showStatus(`Failed to load playlist: ${err.message}`, true);
    }
  }

  let cachedTopArtistNames = null;

  function normalizeTitleKey(name) {
    return String(name || "")
      .toLowerCase()
      .replace(/\s*[-(\[][^\])]*\b(remaster(?:ed)?|live|acoustic|instrumental|remix|radio\s*edit|single\s*version|album\s*version|deluxe|bonus|explicit|clean|sped\s*up|slowed|demo|mono|stereo|edit|mix|version|feat\.?|ft\.?)\b.*$/i, "")
      .replace(/\s*\([^)]*(?:feat\.?|ft\.?|with\s)[^)]*\)/gi, "")
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isNoisyTrackVariant(name) {
    return /\b(remix|live|instrumental|acoustic|sped\s*up|slowed|karaoke|demo|commentary|a\s*cappella|8d\s*audio)\b/i.test(String(name || ""));
  }

  async function getTopArtistBoostSet() {
    if (cachedTopArtistNames) return cachedTopArtistNames;
    const weighted = new Map(); // lowerName -> { name, id, boost }
    if (isDemoMode) {
      cachedTopArtistNames = weighted;
      return cachedTopArtistNames;
    }

    for (const [range, pts] of [["long_term", 10], ["medium_term", 8], ["short_term", 6]]) {
      try {
        const data = await spotifyFetch(`https://api.spotify.com/v1/me/top/artists?limit=50&time_range=${range}`);
        for (const a of data.items || []) {
          if (!a?.name || isArtistBlocked(a.id)) continue;
          const k = a.name.toLowerCase();
          const cur = weighted.get(k) || { name: a.name, id: a.id, boost: 0 };
          cur.boost = Math.max(cur.boost, pts);
          weighted.set(k, cur);
        }
      } catch {
        // Continue with remaining endpoints
      }
    }

    try {
      const followed = await spotifyFetch("https://api.spotify.com/v1/me/following?type=artist&limit=50");
      for (const a of followed?.artists?.items || []) {
        if (!a?.name || isArtistBlocked(a.id)) continue;
        const k = a.name.toLowerCase();
        const cur = weighted.get(k) || { name: a.name, id: a.id, boost: 0 };
        cur.boost += 5;
        weighted.set(k, cur);
      }
    } catch {
      // Optional scope (user-follow-read) if user hasn't reconnected yet
    }

    cachedTopArtistNames = weighted;
    return cachedTopArtistNames;
  }

  function getWeightedArtistsForSimilar(topArtistMap) {
    const stats = new Map();

    for (const id of activePool) {
      const song = state.songs[id];
      if (!song || isSongBlocked(song)) continue;
      const primary = song.artistNames?.split(",")[0]?.trim();
      if (!primary) continue;
      const key = primary.toLowerCase();
      if (!stats.has(key)) {
        stats.set(key, { name: primary, poolCount: 0, libCount: 0, eloBonus: 0 });
      }
      const entry = stats.get(key);
      entry.poolCount += 1;
      entry.eloBonus += Math.max(0, (song.elo || INITIAL_ELO) - INITIAL_ELO) / 60;
    }

    for (const song of Object.values(state.songs)) {
      if (!song || isSongBlocked(song)) continue;
      const primary = song.artistNames?.split(",")[0]?.trim();
      if (!primary) continue;
      const entry = stats.get(primary.toLowerCase());
      if (entry) entry.libCount += 1;
    }

    // Also include Top/Followed artists even if not yet in activePool!
    for (const [key, fav] of topArtistMap.entries()) {
      if (!stats.has(key)) {
        stats.set(key, { name: fav.name, poolCount: 0, libCount: 0, eloBonus: 0 });
      }
    }

    const all = Array.from(stats.values()).map(a => {
      const favBoost = topArtistMap.get(a.name.toLowerCase())?.boost || 0;
      return {
        ...a,
        favBoost,
        score: a.poolCount * 3 + Math.min(6, a.libCount) + a.eloBonus + favBoost
      };
    });

    // Exclude 1-hit wonders whenever we have multi-song or Top/Followed artists
    const strong = all.filter(a => a.poolCount >= 2 || a.libCount >= 2 || a.favBoost > 0);
    const pool = strong.length >= 3 ? strong : all;
    return pool.sort((a, b) => (b.score + Math.random() * 2.5) - (a.score + Math.random() * 2.5));
  }

  const SIMILAR_BATCH_TARGET = 50;

  async function addSimilarSongsToPool() {
    if (activePool.length === 0) {
      showStatus("Load a track pool first so we know which artists you listen to.", true);
      return;
    }

    const existingTitleKeys = new Set(
      activePool.map(id => normalizeTitleKey(state.songs[id]?.name)).filter(Boolean)
    );
    const seenIds = new Set(activePool);

    if (isDemoMode) {
      const demoAll = [
        ...DEMO_BONUS_TRACKS,
        ...Object.values(DEMO_H2H_CATALOG).flat(),
        ...DEMO_TRACKS
      ];
      const candidates = [];
      for (const t of demoAll) {
        if (seenIds.has(t.id)) continue;
        const artistIds = (t.artists || []).map(a => a.id).filter(Boolean);
        if (isSongBlocked({ id: t.id, artistIds, primaryArtistId: artistIds[0] })) continue;
        const titleKey = normalizeTitleKey(t.name);
        if (titleKey && existingTitleKeys.has(titleKey)) continue;
        seenIds.add(t.id);
        if (titleKey) existingTitleKeys.add(titleKey);
        candidates.push({ ...t, isDemo: true, type: "track" });
        if (candidates.length >= SIMILAR_BATCH_TARGET) break;
      }

      if (candidates.length === 0) {
        showStatus("All available demo tracks are already in your pool.", false);
        return;
      }
      ingestTracksIntoPool(candidates, true);
      return;
    }

    const btn = document.getElementById("expandSimilarBtn");
    if (btn) btn.disabled = true;
    showStatus(`Adding up to ${SIMILAR_BATCH_TARGET} similar songs from your top artists...`);

    try {
      const topArtistSet = await getTopArtistBoostSet();
      const rankedArtists = getWeightedArtistsForSimilar(topArtistSet);
      if (rankedArtists.length === 0) {
        showStatus("Could not find weighted artists to match.", true);
        return;
      }

      let candidates = rankedArtists.filter(a => !searchedSimilarArtists.has(a.name));
      if (candidates.length === 0) {
        searchedSimilarArtists.clear();
        candidates = rankedArtists;
      }

      const suggestions = [];
      const collectFromArtists = async (artistList, perArtistLimit, offset = 0) => {
        const BATCH_SIZE = 3;
        for (let i = 0; i < artistList.length && suggestions.length < SIMILAR_BATCH_TARGET; i += BATCH_SIZE) {
          const chunk = artistList.slice(i, i + BATCH_SIZE);
          const results = await Promise.allSettled(chunk.map(async artist => {
            searchedSimilarArtists.add(artist.name);
            const q = encodeURIComponent(`artist:"${artist.name}"`);
            // Spotify 2026 Search limit max is 10
            const data = await spotifyFetch(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=10&offset=${offset}`);
            return { artist, items: data.tracks?.items || [] };
          }));

          for (const res of results) {
            if (res.status !== "fulfilled") continue;
            const { artist, items } = res.value;
            const targetName = artist.name.toLowerCase();
            let perArtistAdded = 0;

            for (const t of items) {
              if (!t?.id || seenIds.has(t.id)) continue;
              const matchesArtist = (t.artists || []).some(a => a.name && a.name.toLowerCase() === targetName);
              if (!matchesArtist) continue;

              const artistIds = (t.artists || []).map(a => a.id).filter(Boolean);
              if (isSongBlocked({ id: t.id, artistIds, primaryArtistId: artistIds[0] })) continue;
              if (isNoisyTrackVariant(t.name)) continue;

              const titleKey = normalizeTitleKey(t.name);
              if (titleKey && existingTitleKeys.has(titleKey)) continue;

              seenIds.add(t.id);
              if (titleKey) existingTitleKeys.add(titleKey);
              suggestions.push(t);
              perArtistAdded += 1;
              if (perArtistAdded >= perArtistLimit || suggestions.length >= SIMILAR_BATCH_TARGET) break;
            }
            if (suggestions.length >= SIMILAR_BATCH_TARGET) break;
          }

          showStatus(`Adding similar songs... (${suggestions.length}/${SIMILAR_BATCH_TARGET} found)`);
        }
      };

      // Pass 1: up to 4 clean hits per artist across up to 18 unsearched heavy-rotation artists
      await collectFromArtists(candidates.slice(0, 18), 4, 0);

      // Pass 2: if under 50, pull from deeper offset / remaining ranked artists
      if (suggestions.length < SIMILAR_BATCH_TARGET) {
        const remaining = rankedArtists.slice(0, 24);
        await collectFromArtists(remaining, 5, 10);
      }

      if (suggestions.length === 0) {
        showStatus("No new clean similar songs found right now — try a broader source.", false);
        return;
      }

      ingestTracksIntoPool(suggestions.slice(0, SIMILAR_BATCH_TARGET), true);
    } catch (err) {
      showStatus(`Could not load similar songs: ${err.message}`, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // =========================================================
  // SPOTIFY LIFETIME STREAMING HISTORY JSON IMPORTER
  // =========================================================
  let historyImportContext = {
    fileCount: 0,
    rawPlays: 0,
    aggregated: [] // [{ key, id, name, artist, album, plays, totalMs, synthetic }]
  };

  function parseSpotifyHistoryEntries(records) {
    const map = new Map();
    let validPlays = 0;

    for (const rec of records) {
      if (!rec || typeof rec !== "object") continue;
      // Extended Streaming History vs 1-year Account Data
      const ms = Number(rec.ms_played ?? rec.msPlayed ?? 0);
      if (ms < 30000) continue; // Ignore < 30s skips

      const uri = rec.spotify_track_uri || "";
      const uriMatch = typeof uri === "string" ? uri.match(/^spotify:track:([A-Za-z0-9]+)$/) : null;
      const trackId = uriMatch ? uriMatch[1] : null;

      const trackName = (rec.master_metadata_track_name ?? rec.trackName ?? "").trim();
      const artistName = (rec.master_metadata_album_artist_name ?? rec.artistName ?? "").trim();
      const albumName = (rec.master_metadata_album_album_name ?? "").trim();

      // Skip podcasts / audiobooks / empty metadata
      if (!trackId && (!trackName || !artistName)) continue;
      if (rec.episode_name && !trackId) continue;

      validPlays += 1;
      const key = trackId ? `id:${trackId}` : `name:${artistName.toLowerCase()}|${trackName.toLowerCase()}`;

      if (!map.has(key)) {
        map.set(key, {
          key,
          id: trackId,
          name: trackName || "Unknown Track",
          artist: artistName || "Unknown Artist",
          album: albumName || "Spotify History",
          plays: 0,
          totalMs: 0
        });
      }
      const item = map.get(key);
      item.plays += 1;
      item.totalMs += ms;
      if (trackName && item.name === "Unknown Track") item.name = trackName;
      if (artistName && item.artist === "Unknown Artist") item.artist = artistName;
      if (albumName && item.album === "Spotify History") item.album = albumName;
    }

    const list = Array.from(map.values())
      .filter(item => {
        if (item.id && state.blocked?.songs?.[item.id]) return false;
        const known = item.id ? state.songs[item.id] : null;
        if (known && isSongBlocked(known)) return false;
        return true;
      })
      .sort((a, b) => b.plays - a.plays || b.totalMs - a.totalMs);

    return { validPlays, list };
  }

  function getFilteredHistoryCandidates() {
    const minPlays = parseInt(document.getElementById("historyMinPlaysSelect").value, 10) || 5;
    const limit = parseInt(document.getElementById("historyLimitSelect").value, 10) || 100;
    return historyImportContext.aggregated
      .filter(x => x.plays >= minPlays)
      .slice(0, limit);
  }

  function renderHistoryImportModal() {
    const filtered = getFilteredHistoryCandidates();
    const minPlays = document.getElementById("historyMinPlaysSelect").value;
    document.getElementById("historySummaryText").textContent =
      `Parsed ${historyImportContext.fileCount} file(s) · ${historyImportContext.rawPlays.toLocaleString()} plays (>=30s) · ${historyImportContext.aggregated.length.toLocaleString()} unique songs · ${filtered.length} matching ${minPlays}+ plays.`;

    const previewEl = document.getElementById("historyPreviewList");
    const confirmBtn = document.getElementById("historyImportConfirmBtn");
    confirmBtn.disabled = filtered.length === 0;
    confirmBtn.textContent = `Load ${filtered.length} Songs`;

    if (filtered.length === 0) {
      previewEl.innerHTML = `<p class="small muted">No songs meet that play count threshold. Try lowering Min Plays.</p>`;
      return;
    }

    previewEl.innerHTML = filtered.slice(0, 30).map((item, idx) => {
      const mins = Math.round(item.totalMs / 60000);
      return `
        <div class="picker-row" style="cursor:default;">
          <span class="rank-cell">${idx + 1}</span>
          <div class="picker-info">
            <div class="picker-title">${esc(item.name)}</div>
            <div class="picker-sub">${esc(item.artist)}${item.album ? ` · ${esc(item.album)}` : ""}</div>
          </div>
          <span class="picker-badge">${item.plays}x · ${mins}m</span>
        </div>
      `;
    }).join("");
  }

  async function handleSpotifyHistoryFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    showStatus(`Reading ${files.length} Spotify history file(s)...`);
    const allRecords = [];
    for (const file of files) {
      try {
        const parsed = JSON.parse(await file.text());
        if (Array.isArray(parsed)) {
          allRecords.push(...parsed);
        }
      } catch {
        // Ignore invalid files and continue
      }
    }

    const { validPlays, list } = parseSpotifyHistoryEntries(allRecords);
    if (list.length === 0) {
      showStatus("No valid Spotify music plays found in the selected file(s).", true);
      return;
    }

    hideStatus();
    historyImportContext = {
      fileCount: files.length,
      rawPlays: validPlays,
      aggregated: list
    };
    document.getElementById("historyModalBackdrop").classList.remove("hidden");
    renderHistoryImportModal();
  }

  function buildFallbackTrackFromHistory(item) {
    const artistId = `hist_art_${item.artist.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
    const albumId = `hist_alb_${item.album.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
    return {
      id: item.id,
      type: "track",
      name: item.name,
      artists: [{ id: artistId, name: item.artist }],
      album: { id: albumId, name: item.album, images: [] },
      isDemo: isDemoMode
    };
  }

  async function resolveAndLoadSpotifyHistory() {
    const candidates = getFilteredHistoryCandidates();
    const mode = document.getElementById("historyLoadModeSelect").value;
    document.getElementById("historyModalBackdrop").classList.add("hidden");
    if (candidates.length === 0) return;

    const append = mode === "merge" && activePool.length > 0;
    const resolvedTracks = [];
    const needLookup = [];

    for (const item of candidates) {
      if (item.id && state.songs[item.id]) {
        const existing = state.songs[item.id];
        if (!isSongBlocked(existing)) {
          resolvedTracks.push({
            id: existing.id,
            type: "track",
            name: existing.name,
            artists: (existing.artistIds || []).map((aid, idx) => ({
              id: aid,
              name: idx === 0 ? existing.artistNames.split(",")[0].trim() : ""
            })),
            album: {
              id: existing.albumId,
              name: existing.albumName,
              images: existing.image ? [{ url: existing.image }] : []
            },
            isDemo: Boolean(existing.isDemo)
          });
        }
      } else {
        needLookup.push(item);
      }
    }

    if (isDemoMode) {
      for (const item of needLookup) {
        if (item.id) {
          resolvedTracks.push(buildFallbackTrackFromHistory(item));
        } else {
          const qName = item.name.toLowerCase();
          const qArt = item.artist.toLowerCase();
          const demoMatch = [...DEMO_TRACKS, ...DEMO_BONUS_TRACKS].find(
            d => d.name.toLowerCase() === qName || (d.name.toLowerCase().includes(qName) && d.artists.some(a => a.name.toLowerCase().includes(qArt)))
          );
          if (demoMatch) {
            resolvedTracks.push({ ...demoMatch, isDemo: true, type: "track" });
          } else {
            resolvedTracks.push(buildFallbackTrackFromHistory({
              ...item,
              id: `hist_${qArt.replace(/[^a-z0-9]/g, "")}_${qName.replace(/[^a-z0-9]/g, "")}`
            }));
          }
        }
      }
      ingestTracksIntoPool(resolvedTracks, append);
      switchTab("battle");
      showStatus(`Imported ${resolvedTracks.length} songs from Spotify history JSON.`, false, true);
      return;
    }

    // Real Spotify resolution: try bulk GET /tracks?ids=..., fallback to single GET /tracks/{id} or search, and fallback to JSON metadata
    const withId = needLookup.filter(x => x.id);
    const withoutId = needLookup.filter(x => !x.id);
    let bulkSupported = true;

    for (let i = 0; i < withId.length; i += 50) {
      const chunk = withId.slice(i, i + 50);
      showStatus(`Resolving history tracks (${Math.min(i + chunk.length, withId.length)}/${withId.length})...`);
      if (bulkSupported) {
        try {
          const idsParam = chunk.map(x => x.id).join(",");
          const data = await spotifyFetch(`https://api.spotify.com/v1/tracks?ids=${idsParam}`);
          const returned = data?.tracks || [];
          chunk.forEach((item, idx) => {
            const t = returned[idx];
            if (t?.id && !isSongBlocked({ id: t.id, artistIds: (t.artists || []).map(a => a.id) })) {
              resolvedTracks.push(t);
            } else if (!t) {
              resolvedTracks.push(buildFallbackTrackFromHistory(item));
            }
          });
          continue;
        } catch {
          bulkSupported = false;
        }
      }

      // Single-track fallback (concurrency 4)
      for (let j = 0; j < chunk.length; j += 4) {
        const sub = chunk.slice(j, j + 4);
        const results = await Promise.all(sub.map(async item => {
          try {
            return await spotifyFetch(`https://api.spotify.com/v1/tracks/${encodeURIComponent(item.id)}`);
          } catch {
            return buildFallbackTrackFromHistory(item);
          }
        }));
        for (const t of results) {
          if (t?.id && !isSongBlocked({ id: t.id, artistIds: (t.artists || []).map(a => a.id) })) {
            resolvedTracks.push(t);
          }
        }
      }
    }

    // 1-year StreamingHistory_music_*.json without URI: resolve via Search (cap at 40 searches to protect quota)
    const searchCap = withoutId.slice(0, 40);
    for (let i = 0; i < searchCap.length; i++) {
      const item = searchCap[i];
      showStatus(`Matching tracks without IDs (${i + 1}/${searchCap.length})...`);
      try {
        const q = encodeURIComponent(`track:"${item.name}" artist:"${item.artist}"`);
        const data = await spotifyFetch(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=1`);
        const t = data?.tracks?.items?.[0];
        if (t?.id && !isSongBlocked({ id: t.id, artistIds: (t.artists || []).map(a => a.id) })) {
          resolvedTracks.push(t);
        }
      } catch {
        // Ignore failed search
      }
    }

    ingestTracksIntoPool(resolvedTracks, append);
    switchTab("battle");
    showStatus(`Loaded ${resolvedTracks.length} songs from your Spotify history JSON!`, false, true);
  }

  async function addCatalogSearchToPool() {
    const query = document.getElementById("catalogSearchInput").value.trim();
    if (!query) return;

    if (isDemoMode) {
      const q = query.toLowerCase();
      const matches = [...DEMO_TRACKS, ...DEMO_BONUS_TRACKS].filter(
        t => t.name.toLowerCase().includes(q) || t.artists.some(a => a.name.toLowerCase().includes(q)) || t.album.name.toLowerCase().includes(q)
      );
      if (!matches.length) {
        showStatus(`No demo tracks matched "${query}".`, true);
        return;
      }
      ingestTracksIntoPool(matches.map(t => ({ ...t, isDemo: true, type: "track" })), activePool.length > 0);
      document.getElementById("catalogSearchInput").value = "";
      return;
    }

    try {
      showStatus(`Searching Spotify for "${query}"...`);
      // Spotify 2026 Search limit max is 10
      const data = await spotifyFetch(`https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=track&limit=10`);
      const items = data.tracks?.items || [];
      if (!items.length) {
        showStatus(`No tracks found for "${query}".`, true);
        return;
      }
      ingestTracksIntoPool(items, activePool.length > 0);
      document.getElementById("catalogSearchInput").value = "";
    } catch (err) {
      showStatus(`Search failed: ${err.message}`, true);
    }
  }

  async function createSpotifyPlaylistFromTop() {
    const resultEl = document.getElementById("createdPlaylistResult");
    resultEl.innerHTML = "";

    if (isDemoMode) {
      showStatus("Connect your Spotify account to export rankings to a real Spotify playlist.", true);
      return;
    }

    const name = document.getElementById("exportPlaylistName").value.trim() || "My Elo Top Tracks";
    const count = parseInt(document.getElementById("exportPlaylistCount").value, 10) || 25;
    const scope = document.getElementById("exportPlaylistScope").value;
    const poolSet = new Set(activePool);

    const ranked = Object.values(state.songs)
      .filter(s => !s.isDemo && !isSongBlocked(s) && s.matches > 0 && (scope === "all" || poolSet.has(s.id)))
      .sort((a, b) => b.elo - a.elo || b.wins - a.wins)
      .slice(0, count);

    if (ranked.length === 0) {
      showStatus("Rank at least 1 song in this scope before exporting a playlist.", true);
      return;
    }

    const btn = document.getElementById("createSpotifyPlaylistBtn");
    btn.disabled = true;
    showStatus(`Creating Spotify playlist "${name}" with ${ranked.length} tracks...`);

    try {
      let playlist;
      const payload = JSON.stringify({
        name,
        description: `Generated by Spotify Elo Arena — Top ${ranked.length} tracks ranked by head-to-head Elo.`,
        public: false
      });

      try {
        playlist = await spotifyFetch("https://api.spotify.com/v1/me/playlists", {
          method: "POST",
          body: payload
        });
      } catch {
        if (!currentUser?.id) throw new Error("Missing user ID to create playlist.");
        playlist = await spotifyFetch(`https://api.spotify.com/v1/users/${encodeURIComponent(currentUser.id)}/playlists`, {
          method: "POST",
          body: payload
        });
      }

      const uris = ranked.map(s => `spotify:track:${s.id}`);
      for (let i = 0; i < uris.length; i += 100) {
        const chunk = uris.slice(i, i + 100);
        try {
          await spotifyFetch(`https://api.spotify.com/v1/playlists/${playlist.id}/items`, {
            method: "POST",
            body: JSON.stringify({ uris: chunk })
          });
        } catch {
          await spotifyFetch(`https://api.spotify.com/v1/playlists/${playlist.id}/tracks`, {
            method: "POST",
            body: JSON.stringify({ uris: chunk })
          });
        }
      }

      const url = playlist.external_urls?.spotify || `https://open.spotify.com/playlist/${playlist.id}`;
      showStatus(`Created "${name}" with ${ranked.length} ranked tracks!`, false, true);
      resultEl.innerHTML = `Playlist ready: <a href="${esc(url)}" target="_blank" rel="noopener">Open "${esc(name)}" in Spotify &rarr;</a>`;
    } catch (err) {
      showStatus(
        `Playlist export failed: ${err.message} (Make sure you checked "Request playlist write access" when logging in.)`,
        true
      );
    } finally {
      btn.disabled = false;
    }
  }

  // =========================================================
  // RENDERING HELPERS
  // =========================================================
  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function fmtDelta(n) {
    return n > 0 ? `+${n}` : `${n}`;
  }

  function renderCoverHtml(entity, cls = "cover-art") {
    if (entity.image) {
      return `<img class="${cls}" src="${esc(entity.image)}" alt="" loading="lazy" />`;
    }
    const initials = (entity.name || "?").split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
    const bg = entity.color || "#263245";
    return `<div class="${cls}" style="background:linear-gradient(135deg, ${esc(bg)}, #141a23);" aria-hidden="true">${esc(initials)}</div>`;
  }

  function updatePoolMeta() {
    const infoEl = document.getElementById("poolInfo");
    const covWrap = document.getElementById("coverageWrap");
    const covFill = document.getElementById("coverageFill");
    const covText = document.getElementById("coverageText");
    const counter = document.getElementById("sessionCounter");

    if (activePool.length === 0) {
      infoEl.textContent = "Select a source and click Load Pool";
      covWrap.classList.add("hidden");
    } else {
      const rankedCount = activePool.filter(id => (state.songs[id]?.matches || 0) > 0).length;
      const pct = Math.round((rankedCount / activePool.length) * 100);
      infoEl.textContent = `${activePool.length} songs in pool · ${rankedCount} battled`;
      covWrap.classList.remove("hidden");
      covFill.style.width = `${pct}%`;
      covText.textContent = `${pct}%`;
    }

    if (counter) {
      counter.textContent = `${state.totalBattles} total`;
    }
  }

  function renderFighter(containerId, song, opponent, side) {
    const el = document.getElementById(containerId);
    const art = state.artists[song.primaryArtistId];
    const alb = state.albums[song.albumId];
    const blind = Boolean(state.settings.blindMode);

    const expWin = expectedScore(song.elo, opponent.elo);
    const pctOdds = Math.round(expWin * 100);
    let winGain;
    let lossDrop;
    if (state.settings.ratingMode === "sequential") {
      const k = getKFactor(song, true);
      winGain = Math.round(k * (1 - expWin));
      lossDrop = Math.round(k * (0 - expWin));
    } else {
      const info = Math.max(PRIOR_LAMBDA, song.fisherInfo || PRIOR_LAMBDA) + expWin * (1 - expWin);
      const effK = Math.max(MIN_K_FACTOR, (1 / ELO_SCALE) / info);
      winGain = Math.round(effK * (1 - expWin));
      lossDrop = Math.round(effK * (0 - expWin));
    }

    const titleHtml = song.url
      ? `<a href="${esc(song.url)}" target="_blank" rel="noopener">${esc(song.name)}</a>`
      : esc(song.name);

    const isPinned = battleMode === "pool" && Boolean(pinnedSongId) && song.id === pinnedSongId;
    el.classList.toggle("pinned-fighter", isPinned);

    const activeH2hRound = battleMode === "h2h" && h2hState && !h2hState.finished
      ? h2hState.rounds[h2hState.idx]
      : null;
    const hitRank = activeH2hRound ? (side === "A" ? activeH2hRound.rankA : activeH2hRound.rankB) : null;
    const hitBadgeHtml = hitRank ? `<span class="stat-chip hit-rank">#${hitRank} Hit</span>` : "";
    const pinnedBadgeHtml = isPinned ? `<span class="stat-chip pinned-chip">Pinned · Calibrating</span>` : "";

    const eloRowHtml = blind
      ? `${hitBadgeHtml}${pinnedBadgeHtml}<span class="stat-chip blind">Blind Mode active — ratings hidden until vote</span>`
      : `
        ${hitBadgeHtml}${pinnedBadgeHtml}
        <span class="stat-chip">Song <strong>${song.elo}</strong> (${song.wins}W-${song.losses}L)</span>
        ${isArtistQualified(art) ? `<span class="stat-chip">Artist <strong>${art.elo}</strong></span>` : ""}
        ${isAlbumQualified(alb) ? `<span class="stat-chip">Album <strong>${alb.elo}</strong></span>` : ""}
        <span class="stat-chip odds">${pctOdds}% win</span>
      `;

    const playerHtml = song.isDemo
      ? `
        <div class="demo-player" data-demo-card="${esc(song.id)}">
          <div class="demo-player-top">
            <div>
              <div class="demo-tag">Interactive Demo Preview</div>
              <div class="demo-vibe">${esc(song.vibe || "Studio Demo Track")}</div>
            </div>
            <button class="btn btn-secondary btn-sm" type="button" data-demo-play="${esc(song.id)}">Play Synth Preview</button>
          </div>
          <div class="demo-bars" aria-hidden="true">
            ${[42, 74, 58, 92, 65, 84, 48, 78, 60, 88, 52, 70].map((h, i) =>
              `<span style="height:${h}%; animation-delay:${(i * 0.08).toFixed(2)}s"></span>`
            ).join("")}
          </div>
        </div>
      `
      : `
        <div class="embed-wrap">
          <iframe
            title="Spotify preview for ${esc(song.name)}"
            src="https://open.spotify.com/embed/track/${encodeURIComponent(song.id)}?utm_source=generator&theme=0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy">
          </iframe>
        </div>
      `;

    const isTouch = window.matchMedia("(hover: none), (max-width: 768px)").matches;
    const stakesText = blind ? (isTouch ? "Blind" : (side === "A" ? "← / A" : "→ / D")) : `${fmtDelta(winGain)} / ${fmtDelta(lossDrop)}`;

    el.innerHTML = `
      <div class="track-header" ${song.isDemo ? "" : 'style="justify-content:flex-end"'}>
        ${song.isDemo ? `${renderCoverHtml(song, "cover-art")}
        <div class="track-meta">
          <div class="track-title" title="${esc(song.name)}">${titleHtml}</div>
          <div class="track-artist" title="${esc(song.artistNames)}">${esc(song.artistNames)}</div>
          <div class="track-album" title="${esc(song.albumName)}">${esc(song.albumName)}</div>
        </div>` : ""}
        <button class="block-trigger-btn" type="button" data-block-open="${esc(song.id)}" title="Block song or artist forever" aria-label="Block ${esc(song.name)} or artist forever">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9"/>
            <line x1="5.7" y1="5.7" x2="18.3" y2="18.3"/>
          </svg>
        </button>
      </div>
      <div class="elo-row">${eloRowHtml}</div>
      ${playerHtml}
      <button class="btn btn-primary pick-btn" type="button" data-pick="${side}">
        <span>Choose This Song${isTouch ? "" : ` (${side === "A" ? "←" : "→"})`}</span>
        <span class="pick-stakes">${esc(stakesText)}</span>
      </button>
    `;

    // Blurred cover glow + entrance animation
    if (song.image) el.style.setProperty("--cover", `url("${String(song.image).replace(/"/g, "%22")}")`);
    else el.style.removeProperty("--cover");
    el.style.setProperty("--tint", song.color || (side === "A" ? "#1db954" : "#d946ef"));
    el.classList.remove("enter-left", "enter-right");
    void el.offsetWidth;
    el.classList.add(side === "A" ? "enter-left" : "enter-right");

    el.querySelector(".pick-btn").addEventListener("click", e => {
      burstConfetti(e.clientX, e.clientY, side === "A" ? "#1db954" : "#d946ef");
      recordBattle(side === "A" ? 1 : 0);
    });

    el.querySelector("[data-block-open]").addEventListener("click", e => {
      e.stopPropagation();
      openBlockSheet(song.id);
    });

    const playBtn = el.querySelector("[data-demo-play]");
    if (playBtn) {
      const playerCard = el.querySelector(".demo-player");
      playBtn.addEventListener("click", () => toggleDemoAudio(song.id, playerCard));
    }
  }

  function burstConfetti(x, y, color) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!x && !y) { x = window.innerWidth / 2; y = window.innerHeight / 2; }
    const colors = [color, "#ffffff", "#e8b339", "#38bdf8"];
    for (let i = 0; i < 22; i++) {
      const p = document.createElement("span");
      p.className = "confetti-bit";
      const ang = Math.random() * Math.PI * 2;
      const dist = 50 + Math.random() * 110;
      p.style.left = x + "px";
      p.style.top = y + "px";
      p.style.background = colors[i % colors.length];
      p.style.setProperty("--dx", Math.cos(ang) * dist + "px");
      p.style.setProperty("--dy", Math.sin(ang) * dist - 40 + "px");
      p.style.setProperty("--rot", Math.random() * 540 - 270 + "deg");
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 800);
    }
  }

  function renderArena() {
    if (!currentPair) return;
    const songA = state.songs[currentPair[0]];
    const songB = state.songs[currentPair[1]];
    if (!songA || !songB) return;
    renderFighter("cardA", songA, songB, "A");
    renderFighter("cardB", songB, songA, "B");
  }

  function colorDelta(n) {
    const cls = n > 0 ? "delta-pos" : n < 0 ? "delta-neg" : "muted";
    return `<span class="mono ${cls}">${fmtDelta(n)}</span>`;
  }

  function showDeltaToast(songA, songB, scoreA, sD, artD, albD) {
    const toast = document.getElementById("deltaToast");
    const headline = scoreA === 1
      ? `<strong>${esc(songA.name)}</strong> defeated ${esc(songB.name)}`
      : scoreA === 0
        ? `<strong>${esc(songB.name)}</strong> defeated ${esc(songA.name)}`
        : `<strong>Tie:</strong> ${esc(songA.name)} &amp; ${esc(songB.name)}`;

    const details = [
      `Song ${colorDelta(sD.deltaA)} / ${colorDelta(sD.deltaB)}`,
      artD ? `Artist ${colorDelta(artD.deltaA)} / ${colorDelta(artD.deltaB)}` : `Artist <span class="muted">same</span>`,
      albD ? `Album ${colorDelta(albD.deltaA)} / ${colorDelta(albD.deltaB)}` : `Album <span class="muted">same</span>`
    ].join(" &middot; ");

    toast.innerHTML = `<span>${headline}</span><span class="small">${details}</span>`;
    toast.classList.add("show");
  }

  // =========================================================
  // RANKINGS (TABLE & TIER LIST)
  // =========================================================
  function winRate(x) {
    if (!x.matches) return 0;
    return ((x.wins + x.ties * 0.5) / x.matches) * 100;
  }

  function renderRankingTab(tabKey, title, itemsMap, type) {
    const container = document.getElementById("rankingsContent");
    if (!container) return;
    const ui = rankingUI[tabKey];
    const poolSet = new Set(activePool);

    let list = Object.values(itemsMap).filter(x => {
      if (type === "song") {
        if ((x.matches || 0) < ui.minMatches) return false;
        if (isSongBlocked(x)) return false;
        return true;
      }
      if (type === "artist") {
        if (!isArtistQualified(x)) return false;
        if ((x.matches || 0) < ui.minMatches) return false;
        return true;
      }
      if (type === "album") {
        if (!isAlbumQualified(x)) return false;
        if (ui.minMatches > 1 && (x.matches || 0) < ui.minMatches) return false;
        return true;
      }
      return true;
    });

    if (ui.scope === "pool" && activePool.length > 0) {
      if (type === "song") {
        list = list.filter(x => poolSet.has(x.id));
      } else if (type === "artist") {
        const poolArtists = new Set();
        activePool.forEach(sid => (state.songs[sid]?.artistIds || []).forEach(aid => poolArtists.add(aid)));
        list = list.filter(x => poolArtists.has(x.id));
      } else if (type === "album") {
        const poolAlbums = new Set(activePool.map(sid => state.songs[sid]?.albumId).filter(Boolean));
        list = list.filter(x => poolAlbums.has(x.id));
      }
    }

    if (ui.query) {
      const q = ui.query.toLowerCase();
      list = list.filter(x =>
        `${x.name} ${x.artistNames || x.artistName || ""} ${x.albumName || ""}`.toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => {
      if (ui.sort === "winrate") return winRate(b) - winRate(a) || b.elo - a.elo;
      if (ui.sort === "matches") return b.matches - a.matches || b.elo - a.elo;
      if (ui.sort === "peak") return (b.peakElo || b.elo) - (a.peakElo || a.elo) || b.elo - a.elo;
      return b.elo - a.elo || b.wins - a.wins;
    });

    let emptyHint = `No ${tabKey} match your current filters yet. Record some battles in the Battle tab first!`;
    if (list.length === 0 && !ui.query && ui.scope === "all") {
      if (type === "artist") {
        const near = Object.values(state.artists)
          .filter(a => !isArtistBlocked(a.id) && (a.ratedSongsCount || 0) > 0 && (a.ratedSongsCount || 0) < MIN_ARTIST_RATED_SONGS)
          .sort((a, b) => b.ratedSongsCount - a.ratedSongsCount)
          .slice(0, 3)
          .map(a => `${esc(a.name)} (${a.ratedSongsCount}/${MIN_ARTIST_RATED_SONGS})`);
        emptyHint = `Artists appear once they have at least <strong>${MIN_ARTIST_RATED_SONGS} rated songs</strong> (Elo = average of their top ${ARTIST_TOP_N} songs).${near.length ? ` Closest: ${near.join(", ")}.` : ""}`;
      } else if (type === "album") {
        const near = Object.values(state.albums)
          .filter(a => (a.ratedSongsCount || 0) > 0 && (a.ratedSongsCount || 0) < MIN_ALBUM_RATED_SONGS)
          .sort((a, b) => b.ratedSongsCount - a.ratedSongsCount)
          .slice(0, 3)
          .map(a => `${esc(a.name)} (${a.ratedSongsCount}/${MIN_ALBUM_RATED_SONGS})`);
        emptyHint = `Albums appear once they have at least <strong>${MIN_ALBUM_RATED_SONGS} rated songs</strong>.${near.length ? ` Closest: ${near.join(", ")}.` : ""}`;
      }
    }

    const subtitleExtra = type === "artist"
      ? ` · top ${ARTIST_TOP_N} avg (min ${MIN_ARTIST_RATED_SONGS} songs)`
      : type === "album"
        ? ` · min ${MIN_ALBUM_RATED_SONGS} rated songs`
        : "";

    const contentHtml = list.length === 0
      ? `<p class="muted" style="padding:24px 0;">${emptyHint}</p>`
      : ui.view === "tiers"
        ? renderTierBoardHtml(list, type)
        : renderTableHtml(list, type);

    container.innerHTML = `
      <div class="surface panel-card">
        <div class="ranking-controls">
          <div class="ranking-title-row">
            <div>
              <h2>${esc(title)}</h2>
              <p class="small muted">${list.length} ranked ${list.length === 1 ? "entry" : "entries"}${subtitleExtra}</p>
            </div>
            <button class="btn btn-secondary btn-sm" type="button" data-share-rankings ${list.length === 0 ? "disabled" : ""}>
              Share Image
            </button>
          </div>
          <div class="ranking-filters">
            <input class="text-input" style="width:190px;" type="search" placeholder="Search ${tabKey}..." value="${esc(ui.query)}" data-r-query="${tabKey}" />
            <select class="select-input select-sm" data-r-sort="${tabKey}">
              <option value="elo" ${ui.sort === "elo" ? "selected" : ""}>Sort: Elo</option>
              <option value="winrate" ${ui.sort === "winrate" ? "selected" : ""}>Sort: Win %</option>
              <option value="matches" ${ui.sort === "matches" ? "selected" : ""}>Sort: Matches</option>
              <option value="peak" ${ui.sort === "peak" ? "selected" : ""}>Sort: Peak Elo</option>
            </select>
            <select class="select-input select-sm" data-r-min="${tabKey}">
              <option value="1" ${ui.minMatches === 1 ? "selected" : ""}>1+ matches</option>
              <option value="3" ${ui.minMatches === 3 ? "selected" : ""}>3+ matches</option>
              <option value="5" ${ui.minMatches === 5 ? "selected" : ""}>5+ matches</option>
              <option value="8" ${ui.minMatches === 8 ? "selected" : ""}>8+ (Established)</option>
            </select>
            <select class="select-input select-sm" data-r-scope="${tabKey}">
              <option value="all" ${ui.scope === "all" ? "selected" : ""}>All Ranked</option>
              <option value="pool" ${ui.scope === "pool" ? "selected" : ""}>Current Pool</option>
            </select>
            <div class="view-segmented">
              <button class="seg-btn ${ui.view === "table" ? "active" : ""}" type="button" data-r-view="table">Table</button>
              <button class="seg-btn ${ui.view === "tiers" ? "active" : ""}" type="button" data-r-view="tiers">Tier List</button>
            </div>
          </div>
        </div>
        ${contentHtml}
      </div>
    `;

    const shareBtn = container.querySelector("[data-share-rankings]");
    if (shareBtn) {
      shareBtn.addEventListener("click", () => {
        openShareRankingsModal(list, { tabKey, title, type, defaultLayout: ui.view });
      });
    }

    container.querySelector("[data-r-query]").addEventListener("input", e => {
      ui.query = e.target.value;
      renderRankingTab(tabKey, title, itemsMap, type);
      const inp = container.querySelector("[data-r-query]");
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    container.querySelector("[data-r-sort]").addEventListener("change", e => {
      ui.sort = e.target.value;
      renderRankingTab(tabKey, title, itemsMap, type);
    });
    container.querySelector("[data-r-min]").addEventListener("change", e => {
      ui.minMatches = parseInt(e.target.value, 10);
      renderRankingTab(tabKey, title, itemsMap, type);
    });
    container.querySelector("[data-r-scope]").addEventListener("change", e => {
      ui.scope = e.target.value;
      renderRankingTab(tabKey, title, itemsMap, type);
    });
    container.querySelectorAll("[data-r-view]").forEach(btn => {
      btn.addEventListener("click", () => {
        ui.view = btn.dataset.rView;
        renderRankingTab(tabKey, title, itemsMap, type);
      });
    });

    if (type === "song") {
      container.querySelectorAll("[data-battle-song]").forEach(btn => {
        btn.addEventListener("click", () => queueSongForBattle(btn.dataset.battleSong));
      });
    }
  }

  function renderTableHtml(list, type) {
    return `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th class="col-tier">Tier</th>
              <th>Name</th>
              ${type === "song" ? `<th class="col-artist-album">Artist &amp; Album</th>` : ""}
              ${type === "album" ? `<th class="col-artist-album">Artist</th>` : ""}
              <th>Elo</th>
              <th class="col-winrate">Win %</th>
              <th>W-L-T</th>
              <th class="col-conf">Confidence</th>
              ${type === "song" ? "<th></th>" : ""}
            </tr>
          </thead>
          <tbody>
            ${list.map((x, i) => {
              const tier = getTier(x.elo);
              const conf = getConfidence(x.matches);
              const wr = Math.round(winRate(x));
              const rankClass = i === 0 ? "rank-1" : i === 1 ? "rank-2" : i === 2 ? "rank-3" : "";
              const nameHtml = x.url
                ? `<a class="entity-name" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`
                : `<span class="entity-name">${esc(x.name)}</span>`;
              const subLine = type === "artist"
                ? `<div class="small muted">${x.ratedSongsCount} songs (top ${x.topSongsCount} avg)</div>`
                : type === "album"
                  ? `<div class="small muted">${x.ratedSongsCount} rated songs</div>`
                  : `<div class="small muted">${x.artistNames ? esc(x.artistNames) : ""}${x.streak >= 3 ? ` · ${x.streak} win streak` : ""}</div>`;

              return `
                <tr>
                  <td class="rank-cell ${rankClass}">${i + 1}</td>
                  <td class="col-tier"><span class="tier-pill tier-${tier}">${tier}</span></td>
                  <td>
                    <div class="entity-cell">
                      ${renderCoverHtml(x, "thumb")}
                      <div>
                        ${nameHtml}
                        ${subLine}
                      </div>
                    </div>
                  </td>
                  ${type === "song" ? `<td class="col-artist-album small muted">${esc(x.artistNames)} &middot; ${esc(x.albumName)}</td>` : ""}
                  ${type === "album" ? `<td class="col-artist-album small muted">${esc(x.artistName)}</td>` : ""}
                  <td class="elo-cell">${x.elo}</td>
                  <td class="col-winrate mono small">${wr}%</td>
                  <td class="mono small muted">${x.wins}-${x.losses}-${x.ties}</td>
                  <td class="col-conf"><span class="conf-badge ${conf.established ? "conf-established" : ""}">${conf.label}</span></td>
                  ${type === "song" ? `<td><button class="btn btn-ghost btn-sm" type="button" data-battle-song="${esc(x.id)}">Battle</button></td>` : ""}
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderTierBoardHtml(list, type) {
    const tiers = [
      { key: "S", range: "1320+", items: [] },
      { key: "A", range: "1250–1319", items: [] },
      { key: "B", range: "1180–1249", items: [] },
      { key: "C", range: "1110–1179", items: [] },
      { key: "D", range: "< 1110", items: [] }
    ];
    const map = Object.fromEntries(tiers.map(t => [t.key, t]));
    list.forEach(item => map[getTier(item.elo)].items.push(item));

    return `
      <div class="tier-board">
        ${tiers.map(t => `
          <div class="tier-row">
            <div class="tier-label-col tier-${t.key}">
              ${t.key}
              <span>${t.range}</span>
            </div>
            <div class="tier-items">
              ${t.items.length === 0
                ? `<span class="small muted">No entries in ${t.key} tier yet</span>`
                : t.items.map(x => `
                  <div class="tier-tile" title="${esc(x.name)} — Elo ${x.elo}">
                    ${renderCoverHtml(x, "thumb")}
                    <div class="tier-tile-info">
                      <div class="tier-tile-name">${esc(x.name)}</div>
                      <div class="tier-tile-sub">${x.elo} · ${x.wins}W-${x.losses}L${x.ties ? `-${x.ties}T` : ""}</div>
                    </div>
                  </div>
                `).join("")
              }
            </div>
          </div>
        `).join("")}
      </div>
    `;
  }

  // =========================================================
  // INSIGHTS & HISTORY TAB
  // =========================================================
  function renderInsightsTab() {
    const container = document.getElementById("tab-insights");
    const rankedSongs = Object.values(state.songs).filter(s => s.matches > 0 && !isSongBlocked(s));
    const rankedArtists = Object.values(state.artists).filter(isArtistQualified);

    const topSong = [...rankedSongs].sort((a, b) => b.elo - a.elo)[0];
    const topArtist = [...rankedArtists].sort((a, b) => b.elo - a.elo)[0];
    const bestStreakSong = [...rankedSongs].sort((a, b) => (b.bestStreak || 0) - (a.bestStreak || 0))[0];

    let upsetHtml = `<div class="metric-value">—</div><div class="metric-sub">No upsets recorded yet</div>`;
    if (state.biggestUpset) {
      const w = state.songs[state.biggestUpset.winnerId];
      const l = state.songs[state.biggestUpset.loserId];
      if (w && l) {
        upsetHtml = `
          <div class="metric-value">+${state.biggestUpset.eloGap} gap</div>
          <div class="metric-sub" title="${esc(w.name)} beat ${esc(l.name)}">${esc(w.name)} beat ${esc(l.name)}</div>
        `;
      }
    }

    // 8-bucket Elo histogram
    const buckets = [
      { label: "<1080", min: -Infinity, max: 1079, count: 0 },
      { label: "1080", min: 1080, max: 1129, count: 0 },
      { label: "1130", min: 1130, max: 1179, count: 0 },
      { label: "1180", min: 1180, max: 1219, count: 0 },
      { label: "1220", min: 1220, max: 1269, count: 0 },
      { label: "1270", min: 1270, max: 1319, count: 0 },
      { label: "1320", min: 1320, max: 1369, count: 0 },
      { label: "1370+", min: 1370, max: Infinity, count: 0 }
    ];
    rankedSongs.forEach(s => {
      const b = buckets.find(x => s.elo >= x.min && s.elo <= x.max);
      if (b) b.count++;
    });
    const maxBucket = Math.max(1, ...buckets.map(b => b.count));

    const fitLine = state.fitStats?.avgSurpriseBits != null
      ? ` · ${state.fitStats.avgSurpriseBits.toFixed(2)} bits surprise (${state.fitStats.explainedPct ?? "—"}% explained)`
      : "";

    container.innerHTML = `
      <div class="insights-grid">
        <div class="surface metric-card">
          <div class="metric-label">Total Battles</div>
          <div class="metric-value mono">${state.totalBattles}</div>
          <div class="metric-sub">${rankedSongs.length} songs · ${state.history.length} saved</div>
        </div>
        <div class="surface metric-card">
          <div class="metric-label">#1 Song</div>
          <div class="metric-value mono">${topSong ? topSong.elo : "—"}</div>
          <div class="metric-sub">${topSong ? esc(topSong.name) : "Battle to crown #1"}</div>
        </div>
        <div class="surface metric-card">
          <div class="metric-label">#1 Artist</div>
          <div class="metric-value mono">${topArtist ? topArtist.elo : "—"}</div>
          <div class="metric-sub">${topArtist ? esc(topArtist.name) : "No artist ranked yet"}</div>
        </div>
        <div class="surface metric-card">
          <div class="metric-label">Biggest Upset</div>
          ${upsetHtml}
        </div>
      </div>

      <div class="surface histogram-card">
        <div class="flex-between">
          <div>
            <h3>Song Elo Distribution</h3>
            <p class="small muted">${state.settings.ratingMode === "mle" ? "Global Min-Surprise fit" : "Sequential Chess Elo"}${fitLine}${bestStreakSong?.bestStreak >= 2 ? ` · Streak: ${esc(bestStreakSong.name)} (${bestStreakSong.bestStreak}W)` : ""}</p>
          </div>
        </div>
        <div class="histogram-bars">
          ${buckets.map(b => {
            const pct = b.count === 0 ? 4 : Math.max(10, Math.round((b.count / maxBucket) * 100));
            return `
              <div class="hist-col" title="${b.label}: ${b.count} songs">
                <span class="hist-count">${b.count}</span>
                <div class="hist-bar" style="height:${pct}%; opacity:${b.count ? 0.9 : 0.16}"></div>
                <span class="hist-label">${b.label}</span>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="surface panel-card">
        <h3 style="margin-bottom:14px;">Recent Battle Log (${state.history.length} all-time saved)</h3>
        ${state.history.length === 0
          ? `<p class="muted">No battles logged yet.</p>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Matchup</th>
                    <th>Result</th>
                    <th>Deltas (Song / Art / Alb)</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.history.slice(0, 80).map(h => {
                    const a = state.songs[h.aId];
                    const b = state.songs[h.bId];
                    if (!a || !b) return "";
                    const res = h.scoreA === 1
                      ? `<strong>${esc(a.name)}</strong>`
                      : h.scoreA === 0
                        ? `<strong>${esc(b.name)}</strong>`
                        : `<span class="muted">Tie</span>`;
                    const deltasCell = h.songDelta
                      ? `${colorDelta(h.songDelta.deltaA)} / ${h.artistDelta ? colorDelta(h.artistDelta.deltaA) : "—"} / ${h.albumDelta ? colorDelta(h.albumDelta.deltaA) : "—"}`
                      : `<span class="muted">recorded</span>`;
                    return `
                      <tr>
                        <td class="small muted">${new Date(h.ts).toLocaleString()}</td>
                        <td>${esc(a.name)} <span class="muted">vs</span> ${esc(b.name)}</td>
                        <td>${res}</td>
                        <td class="mono small">${deltasCell}</td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          `
        }
      </div>
    `;
  }

  function renderBlockedList() {
    ensureBlockedShape();
    const songs = Object.values(state.blocked.songs).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const artists = Object.values(state.blocked.artists).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const total = songs.length + artists.length;

    const badge = document.getElementById("blockedCountBadge");
    if (badge) badge.textContent = `${total} blocked`;

    const listEl = document.getElementById("blockedList");
    if (!listEl) return;

    if (total === 0) {
      listEl.innerHTML = `<p class="small muted">Nothing blocked yet. Tap the block icon on any battle card to hide a song or artist forever.</p>`;
      return;
    }

    const artistRows = artists.map(a => `
      <div class="blocked-row">
        <div class="blocked-info">
          <div class="blocked-title">${esc(a.name)}</div>
          <div class="blocked-kind">Artist &middot; all songs hidden</div>
        </div>
        <button class="btn btn-secondary btn-sm" type="button" data-unblock-artist="${esc(a.id)}">Unblock</button>
      </div>
    `).join("");

    const songRows = songs.map(s => `
      <div class="blocked-row">
        <div class="blocked-info">
          <div class="blocked-title">${esc(s.name)}</div>
          <div class="blocked-kind">Song${s.artistNames ? ` &middot; ${esc(s.artistNames)}` : ""}</div>
        </div>
        <button class="btn btn-secondary btn-sm" type="button" data-unblock-song="${esc(s.id)}">Unblock</button>
      </div>
    `).join("");

    listEl.innerHTML = artistRows + songRows;

    listEl.querySelectorAll("[data-unblock-artist]").forEach(btn => {
      btn.addEventListener("click", () => unblockArtist(btn.dataset.unblockArtist));
    });
    listEl.querySelectorAll("[data-unblock-song]").forEach(btn => {
      btn.addEventListener("click", () => unblockSong(btn.dataset.unblockSong));
    });
  }

  function renderDataTab() {
    const modeSelect = document.getElementById("ratingModeSelect");
    const dynamicKRow = document.getElementById("dynamicKRow");
    const dynamicKToggle = document.getElementById("dynamicKToggle");
    const isSequential = state.settings.ratingMode === "sequential";

    if (modeSelect) modeSelect.value = state.settings.ratingMode || "mle";
    dynamicKToggle.checked = Boolean(state.settings.dynamicK);
    dynamicKToggle.disabled = !isSequential;
    if (dynamicKRow) dynamicKRow.style.opacity = isSequential ? "1" : "0.5";
    document.getElementById("multiArtistToggle").checked = Boolean(state.settings.multiArtist);

    const rankedSongs = Object.values(state.songs).filter(s => s.matches > 0).length;
    document.getElementById("dataStats").innerHTML = `
      <span class="stat-chip">Songs <strong>${rankedSongs}/${Object.keys(state.songs).length}</strong></span>
      <span class="stat-chip">Artists <strong>${Object.keys(state.artists).length}</strong></span>
      <span class="stat-chip">Albums <strong>${Object.keys(state.albums).length}</strong></span>
      <span class="stat-chip">Battles <strong>${state.totalBattles}</strong></span>
    `;
    renderBlockedList();
  }

  // =========================================================
  // CSV & JSON BACKUP / MERGE
  // =========================================================
  function csvCell(val) {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportSongsCsv() {
    const rows = Object.values(state.songs)
      .filter(s => s.matches > 0)
      .sort((a, b) => b.elo - a.elo || b.wins - a.wins);

    if (rows.length === 0) {
      showStatus("No ranked songs to export yet.", true);
      return;
    }

    const header = ["Rank", "Tier", "Song", "Artists", "Album", "Elo", "PeakElo", "Wins", "Losses", "Ties", "Matches", "WinRatePct", "SpotifyURL"];
    const lines = [header.join(",")];
    rows.forEach((s, i) => {
      lines.push([
        i + 1, getTier(s.elo), s.name, s.artistNames, s.albumName,
        s.elo, s.peakElo || s.elo, s.wins, s.losses, s.ties, s.matches,
        winRate(s).toFixed(1), s.url
      ].map(csvCell).join(","));
    });

    downloadFile(
      lines.join("\n"),
      `spotify-elo-songs-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8"
    );
    showStatus(`Exported ${rows.length} ranked songs to CSV.`, false, true);
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function mergeStates(base, incoming) {
    const mergeMap = (target, src) => {
      const out = { ...target };
      for (const [id, item] of Object.entries(src || {})) {
        if (!out[id] || (item.matches || 0) > (out[id].matches || 0)) {
          out[id] = { ...item };
        }
      }
      return out;
    };

    const seenKeys = new Set();
    const mergedHistory = [...(base.history || []), ...(incoming.history || [])]
      .sort((a, b) => b.ts - a.ts)
      .filter(h => {
        const key = `${h.ts}|${h.aId}|${h.bId}`;
        if (seenKeys.has(key)) return false;
        seenKeys.add(key);
        return true;
      });

    return {
      ...defaultState(),
      ...base,
      songs: mergeMap(base.songs, incoming.songs),
      artists: mergeMap(base.artists, incoming.artists),
      albums: mergeMap(base.albums, incoming.albums),
      blocked: {
        songs: { ...(incoming.blocked?.songs || {}), ...(base.blocked?.songs || {}) },
        artists: { ...(incoming.blocked?.artists || {}), ...(base.blocked?.artists || {}) }
      },
      history: mergedHistory,
      totalBattles: Math.max(base.totalBattles || 0, incoming.totalBattles || 0, mergedHistory.length)
    };
  }

  // =========================================================
  // MODAL, NAVIGATION & NOTIFICATIONS
  // =========================================================
  let modalOnConfirm = null;

  function openConfirmModal(title, message, onConfirm) {
    document.getElementById("modalTitle").textContent = title;
    document.getElementById("modalMessage").textContent = message;
    modalOnConfirm = onConfirm;
    document.getElementById("modalBackdrop").classList.remove("hidden");
  }

  function closeConfirmModal() {
    document.getElementById("modalBackdrop").classList.add("hidden");
    modalOnConfirm = null;
  }

  function renderActiveRanking() {
    if (currentRankingKind === "songs") {
      renderRankingTab("songs", "Song Rankings", state.songs, "song");
    } else if (currentRankingKind === "artists") {
      renderRankingTab("artists", "Artist Rankings", state.artists, "artist");
    } else {
      renderRankingTab("albums", "Album Rankings", state.albums, "album");
    }
    document.querySelectorAll(".subnav-btn[data-rank-kind]").forEach(b => {
      const active = b.dataset.rankKind === currentRankingKind;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function switchTab(name) {
    if (name === "songs" || name === "artists" || name === "albums") {
      currentRankingKind = name;
      name = "rankings";
    }
    if (name !== "battle") {
      stopDemoAudio();
      if (pinnedSongId) {
        pinnedSongId = null;
        renderCalibrationBanner();
        if (currentPair && battleMode === "pool") renderArena();
      }
    }
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
    ["battle", "rankings", "insights", "data"].forEach(t => {
      document.getElementById(`tab-${t}`).classList.toggle("hidden", t !== name);
    });

    if (name === "rankings") renderActiveRanking();
    if (name === "insights") renderInsightsTab();
    if (name === "data") renderDataTab();
  }

  function showStatus(msg, isError = false, isSuccess = false) {
    const banner = document.getElementById("statusBanner");
    document.getElementById("statusText").textContent = msg;
    banner.className = `status-banner show ${isError ? "error" : isSuccess ? "success" : ""}`;
  }

  function hideStatus() {
    document.getElementById("statusBanner").classList.remove("show");
  }

  function enterAppView({ demo }) {
    isDemoMode = demo;
    state = loadState();
    if (state.settings.ratingMode === "mle" && state.history.length > 0) {
      recomputeAllFromHistory();
      saveState();
    }
    activePool = [];
    currentPair = null;
    pinnedSongId = null;
    undoStack = [];
    sessionBattles = 0;
    battleMode = "pool";
    h2hState = null;
    h2hPrefetching = false;
    cachedTopArtistNames = null;
    h2hArtistsList = [];

    document.getElementById("loginView").classList.add("hidden");
    document.getElementById("appView").classList.remove("hidden");
    document.getElementById("mainNav").classList.remove("hidden");
    document.getElementById("userControls").classList.remove("hidden");
    document.getElementById("demoPill").classList.toggle("hidden", !demo);
    document.getElementById("switchToSpotifyBtn").classList.toggle("hidden", !demo);
    document.getElementById("logoutBtn").textContent = demo ? "Exit Demo" : "Log out";
    document.getElementById("blindModeToggle").checked = Boolean(state.settings.blindMode);
    document.getElementById("undoBtn").disabled = true;

    switchBattleMode("pool");
    switchTab("battle");
    updatePoolMeta();

    if (demo) {
      document.getElementById("userLabel").textContent = "Sandbox Session";
      populateDemoSources();
      loadSelectedPool(false);
    }
  }

  function exitToLoginView() {
    stopDemoAudio();
    pinnedSongId = null;
    h2hPrefetching = false;
    renderCalibrationBanner();
    if (!isDemoMode) {
      const cid = getAuth().clientId || "";
      localStorage.setItem(LS_AUTH, JSON.stringify({ clientId: cid }));
    }
    isDemoMode = false;
    document.getElementById("appView").classList.add("hidden");
    document.getElementById("mainNav").classList.add("hidden");
    document.getElementById("userControls").classList.add("hidden");
    document.getElementById("demoPill").classList.add("hidden");
    document.getElementById("loginView").classList.remove("hidden");
    hideStatus();
  }

  // =========================================================
  // INITIALIZATION & EVENT BINDING
  // =========================================================
  async function init() {
    document.getElementById("redirectUriText").textContent = REDIRECT_URI;
    const savedAuth = getAuth();
    document.getElementById("clientIdInput").value = savedAuth.clientId || DEFAULT_CLIENT_ID;

    if (window.location.hostname === "localhost") {
      document.getElementById("localhostWarning").classList.remove("hidden");
    }

    document.getElementById("statusClose").addEventListener("click", hideStatus);

    document.getElementById("copyUriBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(REDIRECT_URI);
        showStatus("Redirect URI copied to clipboard.", false, true);
      } catch {
        showStatus("Select and copy the Redirect URI shown in the box.", false);
      }
    });

    document.getElementById("loginBtn").addEventListener("click", startLogin);
    document.getElementById("demoBtn").addEventListener("click", () => enterAppView({ demo: true }));
    document.getElementById("switchToSpotifyBtn").addEventListener("click", exitToLoginView);
    document.getElementById("logoutBtn").addEventListener("click", exitToLoginView);

    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll(".subnav-btn[data-rank-kind]").forEach(btn => {
      btn.addEventListener("click", () => {
        currentRankingKind = btn.dataset.rankKind;
        renderActiveRanking();
      });
    });

    document.querySelectorAll(".subnav-btn[data-battle-mode]").forEach(btn => {
      btn.addEventListener("click", () => {
        switchBattleMode(btn.dataset.battleMode);
      });
    });

    document.getElementById("releasePinnedBtn").addEventListener("click", releasePinnedSong);
    document.getElementById("h2hRandomPairBtn").addEventListener("click", pickRandomH2hPair);
    document.getElementById("startH2hBtn").addEventListener("click", startH2hSeries);
    document.getElementById("h2hFinishBtn").addEventListener("click", finishH2hEndlessSeries);
    document.getElementById("h2hResetBtn").addEventListener("click", () => {
      h2hState = null;
      h2hPrefetching = false;
      currentPair = null;
      updateH2hUiState();
    });

    document.getElementById("h2hArtistASelect").addEventListener("change", e => {
      const selB = document.getElementById("h2hArtistBSelect");
      if (e.target.value && selB.value === e.target.value && h2hArtistsList.length > 1) {
        const alt = h2hArtistsList.find(a => a.id !== e.target.value);
        if (alt) selB.value = alt.id;
      }
    });
    document.getElementById("h2hArtistBSelect").addEventListener("change", e => {
      const selA = document.getElementById("h2hArtistASelect");
      if (e.target.value && selA.value === e.target.value && h2hArtistsList.length > 1) {
        const alt = h2hArtistsList.find(a => a.id !== e.target.value);
        if (alt) selA.value = alt.id;
      }
    });

    document.getElementById("togglePoolOptionsBtn").addEventListener("click", e => {
      const drawer = document.getElementById("poolOptionsDrawer");
      const isHidden = drawer.classList.toggle("hidden");
      e.currentTarget.setAttribute("aria-expanded", isHidden ? "false" : "true");
    });

    document.getElementById("loadSourceBtn").addEventListener("click", () => loadSelectedPool(false));
    document.getElementById("appendSourceBtn").addEventListener("click", () => loadSelectedPool(true));
    document.getElementById("expandSimilarBtn").addEventListener("click", addSimilarSongsToPool);
    document.getElementById("toggleExtraSourcesBtn").addEventListener("click", () => {
      document.getElementById("extraSourcesDrawer").classList.toggle("hidden");
    });
    document.getElementById("loadCustomPlaylistBtn").addEventListener("click", loadCustomPlaylist);
    document.getElementById("catalogSearchBtn").addEventListener("click", addCatalogSearchToPool);
    document.getElementById("catalogSearchInput").addEventListener("keydown", e => {
      if (e.key === "Enter") addCatalogSearchToPool();
    });

    document.getElementById("blindModeToggle").addEventListener("change", e => {
      state.settings.blindMode = e.target.checked;
      saveState();
      renderArena();
    });

    document.getElementById("tieBtn").addEventListener("click", () => recordBattle(0.5));
    document.getElementById("skipBtn").addEventListener("click", skipCurrentMatch);
    document.getElementById("undoBtn").addEventListener("click", undoLastBattle);

    // Settings & Data Tab
    document.getElementById("ratingModeSelect").addEventListener("change", e => {
      state.settings.ratingMode = e.target.value;
      recomputeAllFromHistory();
      saveState();
      renderDataTab();
      renderArena();
      showStatus(
        e.target.value === "mle"
          ? "Switched to Global Min-Surprise Elo — all ratings recomputed from full history."
          : "Switched to Sequential Chess Elo — replayed history chronologically.",
        false,
        true
      );
    });
    document.getElementById("dynamicKToggle").addEventListener("change", e => {
      state.settings.dynamicK = e.target.checked;
      if (state.settings.ratingMode === "sequential") {
        recomputeAllFromHistory();
      }
      saveState();
      renderArena();
    });
    document.getElementById("multiArtistToggle").addEventListener("change", e => {
      state.settings.multiArtist = e.target.checked;
      recomputeAllFromHistory();
      saveState();
      renderArena();
    });
    document.getElementById("createSpotifyPlaylistBtn").addEventListener("click", createSpotifyPlaylistFromTop);

    document.getElementById("exportBtn").addEventListener("click", () => {
      downloadFile(
        JSON.stringify(state, null, 2),
        `spotify-elo-backup-${new Date().toISOString().slice(0, 10)}.json`,
        "application/json"
      );
      showStatus("JSON backup downloaded.", false, true);
    });

    document.getElementById("exportCsvBtn").addEventListener("click", exportSongsCsv);

    document.getElementById("importReplaceBtn").addEventListener("click", () => {
      pendingImportMode = "replace";
      document.getElementById("importFile").click();
    });
    document.getElementById("importMergeBtn").addEventListener("click", () => {
      pendingImportMode = "merge";
      document.getElementById("importFile").click();
    });

    document.getElementById("importFile").addEventListener("change", async e => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed.songs || !parsed.artists || !parsed.albums) {
          throw new Error("Invalid backup file: missing songs, artists, or albums.");
        }
        state = pendingImportMode === "merge"
          ? mergeStates(state, parsed)
          : { ...defaultState(), ...parsed, settings: { ...defaultState().settings, ...(parsed.settings || {}) } };
        if (state.settings.ratingMode === "mle" && state.history.length > 0) {
          recomputeAllFromHistory();
        }
        saveState();
        renderDataTab();
        updatePoolMeta();
        showStatus(`Backup ${pendingImportMode === "merge" ? "merged" : "imported"} successfully.`, false, true);
      } catch (err) {
        showStatus(`Import failed: ${err.message}`, true);
      }
    });

    document.getElementById("resetBtn").addEventListener("click", () => {
      openConfirmModal(
        "Reset All Elo Ratings?",
        "This permanently erases all saved Song, Artist, and Album ratings and battle history in this browser. Export a JSON backup first if you want to keep a copy.",
        () => {
          state = defaultState();
          undoStack = [];
          activePool = [];
          currentPair = null;
          pinnedSongId = null;
          h2hState = null;
          sessionBattles = 0;
          saveState();
          renderCalibrationBanner();
          document.getElementById("arenaContainer").classList.add("hidden");
          if (battleMode === "h2h") updateH2hUiState();
          else nextMatch();
          renderDataTab();
          updatePoolMeta();
          showStatus("All Elo ratings have been reset.", false, true);
        }
      );
    });

    document.getElementById("modalCancel").addEventListener("click", closeConfirmModal);
    document.getElementById("modalBackdrop").addEventListener("click", e => {
      if (e.target.id === "modalBackdrop") closeConfirmModal();
    });
    document.getElementById("modalConfirm").addEventListener("click", () => {
      const fn = modalOnConfirm;
      closeConfirmModal();
      if (fn) fn();
    });

    document.getElementById("blockModalCancel").addEventListener("click", closeBlockSheet);
    document.getElementById("blockModalBackdrop").addEventListener("click", e => {
      if (e.target.id === "blockModalBackdrop") closeBlockSheet();
    });

    document.getElementById("shareModalClose").addEventListener("click", closeShareModal);
    document.getElementById("shareModalBackdrop").addEventListener("click", e => {
      if (e.target.id === "shareModalBackdrop") closeShareModal();
    });
    document.querySelectorAll("[data-share-layout]").forEach(btn => {
      btn.addEventListener("click", () => {
        shareContext.layout = btn.dataset.shareLayout;
        refreshSharePreview();
      });
    });
    document.getElementById("shareLimitSelect").addEventListener("change", e => {
      shareContext.limit = parseInt(e.target.value, 10) || 10;
      refreshSharePreview();
    });
    document.getElementById("shareDownloadBtn").addEventListener("click", downloadShareImage);
    document.getElementById("shareNativeBtn").addEventListener("click", shareNativeImage);
    document.getElementById("shareCopyBtn").addEventListener("click", copyShareImage);

    // Spotify Streaming History JSON Importer
    const triggerHistoryFilePicker = () => document.getElementById("spotifyHistoryFileInput").click();
    document.getElementById("importSpotifyHistoryBtn").addEventListener("click", triggerHistoryFilePicker);
    document.getElementById("dataImportHistoryBtn").addEventListener("click", triggerHistoryFilePicker);
    document.getElementById("historyPickOtherBtn").addEventListener("click", triggerHistoryFilePicker);
    document.getElementById("spotifyHistoryFileInput").addEventListener("change", e => {
      const files = e.target.files;
      if (files && files.length) handleSpotifyHistoryFiles(files);
      e.target.value = "";
    });
    document.getElementById("historyMinPlaysSelect").addEventListener("change", renderHistoryImportModal);
    document.getElementById("historyLimitSelect").addEventListener("change", renderHistoryImportModal);
    document.getElementById("historyImportConfirmBtn").addEventListener("click", resolveAndLoadSpotifyHistory);
    document.getElementById("historyModalClose").addEventListener("click", () => {
      document.getElementById("historyModalBackdrop").classList.add("hidden");
    });
    document.getElementById("historyModalBackdrop").addEventListener("click", e => {
      if (e.target.id === "historyModalBackdrop") document.getElementById("historyModalBackdrop").classList.add("hidden");
    });

    // Keyboard shortcuts on Battle tab
    window.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        closeConfirmModal();
        closeBlockSheet();
        closeShareModal();
        document.getElementById("historyModalBackdrop").classList.add("hidden");
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (document.getElementById("tab-battle").classList.contains("hidden") || !currentPair) return;

      const k = e.key.toLowerCase();
      if (e.key === "ArrowLeft" || k === "a") { e.preventDefault(); recordBattle(1); }
      else if (e.key === "ArrowRight" || k === "d") { e.preventDefault(); recordBattle(0); }
      else if (k === "t") { e.preventDefault(); recordBattle(0.5); }
      else if (k === "s") { e.preventDefault(); skipCurrentMatch(); }
      else if (k === "z") { e.preventDefault(); undoLastBattle(); }
      else if (k === "b") {
        e.preventDefault();
        state.settings.blindMode = !state.settings.blindMode;
        document.getElementById("blindModeToggle").checked = state.settings.blindMode;
        saveState();
        renderArena();
      }
    });

    // OAuth callback & session restore
    await handleCallbackIfPresent();
    const token = await getValidToken();
    const savedSession = readSession();
    if (token) {
      enterAppView({ demo: false });
      try {
        await loadUserAndPlaylists();
      } catch (err) {
        showStatus(err.message, true);
      }
      if (savedSession && !savedSession.demo) restoreSession(savedSession);
    } else if (savedSession && savedSession.demo) {
      enterAppView({ demo: true });
      restoreSession(savedSession);
    }
    sessionReady = true;
    setInterval(persistSession, 1500);
    window.addEventListener("beforeunload", persistSession);
    document.addEventListener("visibilitychange", persistSession);
  }

  // =========================================================
  // SESSION PERSISTENCE (restore battle screen after reload)
  // =========================================================
  const LS_SESSION = "spotify_elo_arena_session_v1";
  let sessionReady = false;

  function readSession() {
    try { return JSON.parse(localStorage.getItem(LS_SESSION) || "null"); } catch { return null; }
  }

  function persistSession() {
    if (!sessionReady) return;
    try {
      if (document.getElementById("appView").classList.contains("hidden")) {
        localStorage.removeItem(LS_SESSION);
        return;
      }
      const activeTab = document.querySelector(".tab-btn.active")?.dataset.tab || "battle";
      localStorage.setItem(LS_SESSION, JSON.stringify({
        demo: isDemoMode,
        tab: activeTab,
        rankKind: currentRankingKind,
        battleMode,
        activePool,
        currentPair,
        pinnedSongId,
        recentPairs,
        recentTrackIds,
        sessionBattles,
        h2hState,
        source: document.getElementById("sourceSelect")?.value || "",
        h2hA: document.getElementById("h2hArtistASelect")?.value || "",
        h2hB: document.getElementById("h2hArtistBSelect")?.value || ""
      }));
    } catch { /* storage full: ignore */ }
  }

  function restoreSession(s) {
    try {
      activePool = (s.activePool || []).filter(id => state.songs[id] && !isSongBlocked(state.songs[id]));
      recentPairs = s.recentPairs || [];
      recentTrackIds = s.recentTrackIds || [];
      sessionBattles = s.sessionBattles || 0;
      pinnedSongId = s.pinnedSongId && state.songs[s.pinnedSongId] ? s.pinnedSongId : null;
      h2hState = s.h2hState || null;
      const src = document.getElementById("sourceSelect");
      if (src && s.source && [...src.options].some(o => o.value === s.source)) src.value = s.source;

      if (s.battleMode === "h2h") {
        switchBattleMode("h2h");
        const a = document.getElementById("h2hArtistASelect");
        const b = document.getElementById("h2hArtistBSelect");
        if (!h2hState) {
          if (a && s.h2hA && [...a.options].some(o => o.value === s.h2hA)) a.value = s.h2hA;
          if (b && s.h2hB && [...b.options].some(o => o.value === s.h2hB)) b.value = s.h2hB;
        }
      } else {
        switchBattleMode("pool", { skipMatch: true });
        const p = s.currentPair;
        const ok = Array.isArray(p) && p.every(id => state.songs[id] && !isSongBlocked(state.songs[id]));
        if (ok && activePool.length >= 2) {
          currentPair = [p[0], p[1]];
          document.getElementById("arenaEmpty").classList.add("hidden");
          document.getElementById("arenaContainer").classList.remove("hidden");
          renderCalibrationBanner();
          renderArena();
        } else if (activePool.length >= 2) {
          nextMatch();
        }
        updatePoolMeta();
      }
      switchTab(s.tab === "rankings" ? (s.rankKind || "songs") : (s.tab || "battle"));
    } catch (err) {
      console.warn("Session restore failed", err);
    }
  }

  // =========================================================
  // RANKINGS PNG SHARE CARD GENERATOR
  // =========================================================
  let shareContext = {
    list: [],
    tabKey: "songs",
    title: "Song Rankings",
    type: "song",
    layout: "table",
    limit: 10,
    blob: null,
    url: null
  };

  function roundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function clipCanvasText(ctx, text, maxW) {
    const str = String(text ?? "");
    if (ctx.measureText(str).width <= maxW) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(out + "…").width > maxW) {
      out = out.slice(0, -1);
    }
    return out + "…";
  }

  function loadImageForCanvas(url) {
    if (!url) return Promise.resolve(null);
    return new Promise(resolve => {
      const img = new Image();
      let done = false;
      const timer = setTimeout(() => {
        if (!done) { done = true; resolve(null); }
      }, 1500);
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (!done) { done = true; clearTimeout(timer); resolve(img); }
      };
      img.onerror = () => {
        if (!done) { done = true; clearTimeout(timer); resolve(null); }
      };
      img.src = url;
    });
  }

  function drawCanvasThumb(ctx, entity, img, x, y, size, radius) {
    ctx.save();
    roundedRectPath(ctx, x, y, size, size, radius);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, x, y, size, size);
    } else {
      const grad = ctx.createLinearGradient(x, y, x + size, y + size);
      grad.addColorStop(0, entity.color || "#263245");
      grad.addColorStop(1, "#141a23");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, size, size);

      const initials = (entity.name || "?").split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = `700 ${Math.round(size * 0.36)}px "Space Grotesk", Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(initials, x + size / 2, y + size / 2 + 1);
    }
    ctx.restore();

    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1;
    roundedRectPath(ctx, x, y, size, size, radius);
    ctx.stroke();
  }

  function tierColors(tier) {
    if (tier === "S") return { bg: "rgba(232,179,57,0.22)", fg: "#e8b339" };
    if (tier === "A") return { bg: "rgba(29,185,84,0.22)", fg: "#1db954" };
    if (tier === "B") return { bg: "rgba(92,164,242,0.20)", fg: "#7cc0ff" };
    if (tier === "C") return { bg: "rgba(154,167,184,0.18)", fg: "#c5cedb" };
    return { bg: "rgba(229,83,75,0.20)", fg: "#f08a84" };
  }

  async function renderRankingsCanvasBlob(ctxData) {
    const { list, title, type, layout, limit } = ctxData;
    const W = 1080;
    const pad = 56;
    const innerW = W - pad * 2;
    const headerH = 186;
    const footerH = 74;

    const itemsToDraw = layout === "tiers" ? list.slice(0, 45) : list.slice(0, limit);
    const loadedImgs = await Promise.all(itemsToDraw.map(x => loadImageForCanvas(x.image)));
    const imgMap = new Map(itemsToDraw.map((x, idx) => [x.id, loadedImgs[idx]]));

    // Precompute tier layout geometry if needed
    let tierRows = [];
    let bodyH = 0;
    const rowH = 88;
    const rowGap = 10;

    if (layout === "tiers") {
      const tiersDef = [
        { key: "S", range: "1320+" },
        { key: "A", range: "1250–1319" },
        { key: "B", range: "1180–1249" },
        { key: "C", range: "1110–1179" },
        { key: "D", range: "< 1110" }
      ];
      const byTier = Object.fromEntries(tiersDef.map(t => [t.key, []]));
      itemsToDraw.forEach(item => byTier[getTier(item.elo)].push(item));

      const cols = 3;
      const tileH = 66;
      const tileGap = 10;
      const innerPad = 14;
      tierRows = tiersDef.map(t => {
        const items = byTier[t.key];
        const lines = Math.max(1, Math.ceil(items.length / cols));
        const h = Math.max(94, innerPad * 2 + lines * tileH + Math.max(0, lines - 1) * tileGap);
        return { ...t, items, h, tileH, tileGap, innerPad, cols };
      });
      bodyH = tierRows.reduce((s, r) => s + r.h, 0) + (tierRows.length - 1) * 12;
    } else {
      bodyH = itemsToDraw.length * rowH + Math.max(0, itemsToDraw.length - 1) * rowGap;
    }

    const H = headerH + bodyH + footerH;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // Background + top emerald glow
    ctx.fillStyle = "#0a0d12";
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, -60, 40, W / 2, -60, 620);
    glow.addColorStop(0, "rgba(29, 185, 84, 0.20)");
    glow.addColorStop(1, "rgba(29, 185, 84, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 480);

    // Header badge & title
    roundedRectPath(ctx, pad, 52, 46, 46, 13);
    ctx.fillStyle = "rgba(29, 185, 84, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(29, 185, 84, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Spotify wave arcs inside mark
    ctx.strokeStyle = "#1db954";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    [[pad + 12, 68, pad + 34, 70], [pad + 14, 76, pad + 32, 78], [pad + 16, 84, pad + 30, 85]].forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, y1 - 3, x2, y2);
      ctx.stroke();
    });

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#f2f5f9";
    ctx.font = `700 40px "Space Grotesk", Inter, sans-serif`;
    const heading = layout === "tiers" ? `${title} — Tier List` : `Top ${itemsToDraw.length} ${title.replace(" Rankings", "s")}`;
    ctx.fillText(clipCanvasText(ctx, heading, innerW - 64), pad + 62, 86);

    const userTag = !isDemoMode && currentUser?.display_name ? `${currentUser.display_name} · ` : (isDemoMode ? "Demo · " : "");
    const modelLabel = state.settings.ratingMode === "mle" ? "Global Min-Surprise Elo" : "Sequential Elo";
    const dateStr = new Date().toISOString().slice(0, 10);
    ctx.fillStyle = "#8a97a8";
    ctx.font = `500 22px Inter, sans-serif`;
    ctx.fillText(`${userTag}${modelLabel} · ${state.totalBattles} ${state.totalBattles === 1 ? "battle" : "battles"} · ${dateStr}`, pad, 136);

    // Subtle divider
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, 160);
    ctx.lineTo(W - pad, 160);
    ctx.stroke();

    // Body rendering
    let cursorY = headerH;
    if (layout === "tiers") {
      const labelColW = 104;
      const itemsAreaW = innerW - labelColW;

      for (const r of tierRows) {
        roundedRectPath(ctx, pad, cursorY, innerW, r.h, 16);
        ctx.fillStyle = "#111720";
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.09)";
        ctx.stroke();

        // Colored left tier block
        const tc = tierColors(r.key);
        ctx.save();
        roundedRectPath(ctx, pad, cursorY, innerW, r.h, 16);
        ctx.clip();
        ctx.fillStyle = tc.bg;
        ctx.fillRect(pad, cursorY, labelColW, r.h);
        ctx.restore();

        ctx.fillStyle = tc.fg;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `700 32px "Space Grotesk", Inter, sans-serif`;
        ctx.fillText(r.key, pad + labelColW / 2, cursorY + r.h / 2 - 10);
        ctx.font = `500 14px "JetBrains Mono", monospace`;
        ctx.fillText(r.range, pad + labelColW / 2, cursorY + r.h / 2 + 16);

        if (r.items.length === 0) {
          ctx.fillStyle = "#697586";
          ctx.textAlign = "left";
          ctx.font = `500 18px Inter, sans-serif`;
          ctx.fillText(`No entries in ${r.key} tier`, pad + labelColW + 20, cursorY + r.h / 2);
        } else {
          const tileW = (itemsAreaW - r.innerPad * 2 - (r.cols - 1) * r.tileGap) / r.cols;
          r.items.forEach((item, idx) => {
            const col = idx % r.cols;
            const row = Math.floor(idx / r.cols);
            const tx = pad + labelColW + r.innerPad + col * (tileW + r.tileGap);
            const ty = cursorY + r.innerPad + row * (r.tileH + r.tileGap);

            roundedRectPath(ctx, tx, ty, tileW, r.tileH, 10);
            ctx.fillStyle = "#171f2b";
            ctx.fill();
            ctx.strokeStyle = "rgba(255,255,255,0.07)";
            ctx.stroke();

            drawCanvasThumb(ctx, item, imgMap.get(item.id), tx + 8, ty + 8, 50, 7);

            ctx.textAlign = "left";
            ctx.textBaseline = "alphabetic";
            ctx.fillStyle = "#f2f5f9";
            ctx.font = `600 17px Inter, sans-serif`;
            ctx.fillText(clipCanvasText(ctx, item.name, tileW - 76), tx + 66, ty + 29);

            ctx.fillStyle = "#1db954";
            ctx.font = `700 15px "JetBrains Mono", monospace`;
            ctx.fillText(`${item.elo} · ${item.wins}W-${item.losses}L`, tx + 66, ty + 51);
          });
        }
        cursorY += r.h + 12;
      }
    } else {
      itemsToDraw.forEach((item, i) => {
        const y = cursorY + i * (rowH + rowGap);
        roundedRectPath(ctx, pad, y, innerW, rowH, 14);
        ctx.fillStyle = i === 0 ? "#18222e" : "#131922";
        ctx.fill();
        ctx.strokeStyle = i === 0 ? "rgba(29, 185, 84, 0.35)" : "rgba(255,255,255,0.08)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Rank number
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = i === 0 ? "#e8b339" : i === 1 ? "#b6c5d8" : i === 2 ? "#cd8854" : "#8a97a8";
        ctx.font = `700 24px "JetBrains Mono", monospace`;
        ctx.fillText(`${i + 1}`, pad + 34, y + rowH / 2);

        // Tier pill
        const tier = getTier(item.elo);
        const tc = tierColors(tier);
        roundedRectPath(ctx, pad + 64, y + rowH / 2 - 16, 32, 32, 8);
        ctx.fillStyle = tc.bg;
        ctx.fill();
        ctx.fillStyle = tc.fg;
        ctx.font = `700 18px "Space Grotesk", Inter, sans-serif`;
        ctx.fillText(tier, pad + 80, y + rowH / 2 + 1);

        // Cover art
        drawCanvasThumb(ctx, item, imgMap.get(item.id), pad + 112, y + 16, 56, 9);

        // Title & subtitle
        const textX = pad + 184;
        const maxTextW = innerW - 350;
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = "#f2f5f9";
        ctx.font = `700 23px Inter, sans-serif`;
        ctx.fillText(clipCanvasText(ctx, item.name, maxTextW), textX, y + 39);

        const sub = type === "song"
          ? `${item.artistNames || ""} · ${item.albumName || ""}`
          : type === "artist"
            ? `${item.ratedSongsCount} rated songs (top ${item.topSongsCount} avg)`
            : `${item.artistName || ""} · ${item.ratedSongsCount} rated songs`;
        ctx.fillStyle = "#8a97a8";
        ctx.font = `500 17px Inter, sans-serif`;
        ctx.fillText(clipCanvasText(ctx, sub, maxTextW), textX, y + 66);

        // Right-aligned Elo + record
        ctx.textAlign = "right";
        ctx.fillStyle = "#1db954";
        ctx.font = `700 27px "JetBrains Mono", monospace`;
        ctx.fillText(`${item.elo}`, W - pad - 20, y + 41);

        ctx.fillStyle = "#8a97a8";
        ctx.font = `500 16px "JetBrains Mono", monospace`;
        ctx.fillText(`${item.wins}W-${item.losses}L${item.ties ? `-${item.ties}T` : ""}`, W - pad - 20, y + 66);
      });
    }

    // Footer watermark
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#6e7b8c";
    ctx.font = `600 18px Inter, sans-serif`;
    ctx.fillText("Spotify Elo Arena", pad, H - footerH / 2);
    ctx.textAlign = "right";
    ctx.font = `500 17px "JetBrains Mono", monospace`;
    ctx.fillText("davidseelmann.github.io/Spotify", W - pad, H - footerH / 2);

    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode PNG image."));
      }, "image/png");
    });
  }

  async function refreshSharePreview() {
    const imgEl = document.getElementById("sharePreviewImg");
    const genEl = document.getElementById("shareGenerating");
    const limitSel = document.getElementById("shareLimitSelect");
    const nativeBtn = document.getElementById("shareNativeBtn");

    document.querySelectorAll("[data-share-layout]").forEach(b => {
      b.classList.toggle("active", b.dataset.shareLayout === shareContext.layout);
    });
    limitSel.classList.toggle("hidden", shareContext.layout === "tiers");

    genEl.classList.remove("hidden");
    imgEl.classList.add("hidden");

    try {
      const blob = await renderRankingsCanvasBlob(shareContext);
      if (shareContext.url) URL.revokeObjectURL(shareContext.url);
      shareContext.blob = blob;
      shareContext.url = URL.createObjectURL(blob);
      imgEl.src = shareContext.url;
      imgEl.classList.remove("hidden");

      const file = new File([blob], `spotify-elo-${shareContext.tabKey}.png`, { type: "image/png" });
      const canNative = Boolean(navigator.canShare && navigator.canShare({ files: [file] }));
      nativeBtn.classList.toggle("hidden", !canNative);
    } catch (err) {
      showStatus(`Image export failed: ${err.message}`, true);
    } finally {
      genEl.classList.add("hidden");
    }
  }

  function openShareRankingsModal(list, { tabKey, title, type, defaultLayout }) {
    if (!list || list.length === 0) return;
    shareContext = {
      ...shareContext,
      list,
      tabKey,
      title,
      type,
      layout: defaultLayout === "tiers" ? "tiers" : "table",
      limit: parseInt(document.getElementById("shareLimitSelect").value, 10) || 10
    };
    document.getElementById("shareModalBackdrop").classList.remove("hidden");
    refreshSharePreview();
  }

  function closeShareModal() {
    document.getElementById("shareModalBackdrop").classList.add("hidden");
  }

  function downloadShareImage() {
    if (!shareContext.blob) return;
    const filename = `spotify-elo-${shareContext.tabKey}-${new Date().toISOString().slice(0, 10)}.png`;
    const url = shareContext.url || URL.createObjectURL(shareContext.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showStatus(`Downloaded ${filename}.`, false, true);
  }

  async function shareNativeImage() {
    if (!shareContext.blob || !navigator.share) return;
    const filename = `spotify-elo-${shareContext.tabKey}.png`;
    const file = new File([shareContext.blob], filename, { type: "image/png" });
    try {
      await navigator.share({
        title: `${shareContext.title} — Spotify Elo Arena`,
        files: [file]
      });
    } catch (err) {
      if (err.name !== "AbortError") {
        downloadShareImage();
      }
    }
  }

  async function copyShareImage() {
    if (!shareContext.blob) return;
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
      showStatus("Clipboard image copy isn't supported in this browser — use Download PNG.", true);
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": shareContext.blob })]);
      showStatus("Rankings image copied to clipboard!", false, true);
    } catch {
      showStatus("Could not copy image to clipboard — use Download PNG.", true);
    }
  }

  init();
})();
