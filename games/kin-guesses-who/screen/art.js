/* Milo the Mind Reader: original character art for Milo the Mind Reader, drawn as inline SVG (no image files).
   A friendly little android with a glowing screen face, an antenna light and a hover glow. Moods: idle, think, sure, oops, win, lost. */
(function (root) {
  "use strict";
  const G = "#7ff3ff";   // face-screen glow colour
  const EYES = {
    idle: `<rect x="78" y="86" width="13" height="17" rx="6"/><rect x="109" y="86" width="13" height="17" rx="6"/>`,
    think: `<rect x="78" y="90" width="13" height="10" rx="5"/><rect x="109" y="86" width="13" height="16" rx="6"/><path d="M104 78 l20 -4" stroke="${G}" stroke-width="3.5" stroke-linecap="round"/>`,
    sure: `<path d="M77 97 q7 -10 14 0" stroke="${G}" stroke-width="4.5" fill="none" stroke-linecap="round"/><path d="M109 97 q7 -10 14 0" stroke="${G}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`,
    oops: `<circle cx="84" cy="94" r="9" fill="none" stroke="${G}" stroke-width="4"/><circle cx="116" cy="94" r="9" fill="none" stroke="${G}" stroke-width="4"/>`,
    win: `<path d="M76 96 l8 -8 l8 8" stroke="${G}" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M108 96 l8 -8 l8 8" stroke="${G}" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    lost: `<path d="M77 92 q7 7 14 2" stroke="${G}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M109 94 q7 5 14 -2" stroke="${G}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  };
  const MOUTH = {
    idle: `<path d="M90 114 q10 8 20 0" stroke="${G}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
    think: `<path d="M92 116 h6 m4 0 h6" stroke="${G}" stroke-width="3.5" stroke-linecap="round"/>`,
    sure: `<path d="M86 111 q14 13 28 0" stroke="${G}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
    oops: `<rect x="94" y="110" width="12" height="10" rx="5" fill="none" stroke="${G}" stroke-width="3.5"/>`,
    win: `<path d="M84 109 h32 q-2 14 -16 14 q-14 0 -16 -14 z" fill="${G}" opacity=".9"/>`,
    lost: `<path d="M90 119 q10 -8 20 0" stroke="${G}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
  };
  const LABEL = { idle: "friendly", think: "thoughtful", sure: "confident", oops: "surprised", win: "delighted", lost: "puzzled" };
  function milo(mood) {
    mood = EYES[mood] ? mood : "idle";
    return `<svg class="milo mood-${mood}" viewBox="0 0 200 230" role="img" aria-label="Milo the Mind Reader looks ${LABEL[mood]}">
  <defs>
    <radialGradient id="kgGlow" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="#8be9ff" stop-opacity=".35"/><stop offset="1" stop-color="#8b7cf6" stop-opacity="0"/></radialGradient>
    <linearGradient id="kgShell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#e4e1f5"/><stop offset="1" stop-color="#a9a3c9"/></linearGradient>
    <linearGradient id="kgVisor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1640"/><stop offset="1" stop-color="#0b0a1c"/></linearGradient>
    <linearGradient id="kgAccent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#f4c271"/></linearGradient>
    <radialGradient id="kgJet" cx="50%" cy="0%" r="80%"><stop offset="0" stop-color="#9ff6ff" stop-opacity=".9"/><stop offset="1" stop-color="#8b7cf6" stop-opacity="0"/></radialGradient>
  </defs>
  <circle cx="100" cy="112" r="96" fill="url(#kgGlow)" class="halo"/>
  <g class="spirit">
    <line x1="100" y1="44" x2="100" y2="24" stroke="#a9a3c9" stroke-width="4" stroke-linecap="round"/>
    <circle class="flick" cx="100" cy="20" r="7" fill="#f4c271"/><circle cx="98" cy="18" r="2.2" fill="#fff"/>
    <rect x="48" y="44" width="104" height="96" rx="34" fill="url(#kgShell)" stroke="#8a84ad" stroke-width="2"/>
    <rect x="40" y="80" width="12" height="28" rx="6" fill="url(#kgAccent)"/><rect x="148" y="80" width="12" height="28" rx="6" fill="url(#kgAccent)"/>
    <rect x="62" y="62" width="76" height="66" rx="24" fill="url(#kgVisor)" stroke="#3b3470" stroke-width="2"/>
    <path d="M70 70 q10 -4 22 -3" stroke="#ffffff30" stroke-width="4" fill="none" stroke-linecap="round"/>
    <g fill="${G}">${EYES[mood]}</g>${MOUTH[mood]}
    <ellipse cx="72" cy="114" rx="6" ry="3.5" fill="#ff9ccf" opacity=".55"/><ellipse cx="128" cy="114" rx="6" ry="3.5" fill="#ff9ccf" opacity=".55"/>
    <path d="M70 140 h60 q8 0 8 8 v18 q0 14 -14 14 h-48 q-14 0 -14 -14 v-18 q0 -8 8 -8 z" fill="url(#kgShell)" stroke="#8a84ad" stroke-width="2"/>
    <path class="flick2" d="M100 166 c-8 -6 -12 -10 -12 -15 a6 6 0 0 1 12 -2 a6 6 0 0 1 12 2 c0 5 -4 9 -12 15 z" fill="url(#kgAccent)"/>
    <path d="M62 150 q-14 6 -16 20" stroke="#cfcae6" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M138 150 q14 6 16 20" stroke="#cfcae6" stroke-width="9" fill="none" stroke-linecap="round"/>
    <g class="sparks" fill="#bff8ff"><circle cx="36" cy="62" r="2.2"/><circle cx="166" cy="54" r="1.8"/><circle cx="160" cy="140" r="2"/><circle cx="40" cy="150" r="1.6"/></g>
  </g>
  <g class="lantern">
    <ellipse cx="100" cy="196" rx="30" ry="22" fill="url(#kgJet)"/>
    <ellipse cx="100" cy="212" rx="50" ry="8" fill="#000" opacity=".35"/>
  </g>
</svg>`;
  }
  const ICONS = { anything: "✨", people: "🌟", fictional: "📖", animals: "🦊", objects: "🍎", places: "🗺️", mykins: "💜" };
  root.GWArt = { milo, oracle: milo, ICONS };
})(typeof globalThis !== "undefined" ? globalThis : this);
