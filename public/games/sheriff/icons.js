/**
 * Custom Hand-Crafted Medieval SVG Illustrations & UI Icons
 * Replaces raw emojis with crisp, shaded vector artwork for Sheriff of Nottingham
 */
window.GameIcons = (() => {
  const GOODS_SVG = {
    apple: `<svg viewBox="0 0 64 64" class="good-svg" aria-hidden="true">
      <defs>
        <radialGradient id="g-apple" cx="38%" cy="32%" r="62%">
          <stop offset="0%" stop-color="#ff6b6b"/>
          <stop offset="55%" stop-color="#d62828"/>
          <stop offset="100%" stop-color="#7f1010"/>
        </radialGradient>
        <linearGradient id="g-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#80ed99"/>
          <stop offset="100%" stop-color="#2b9348"/>
        </linearGradient>
      </defs>
      <path d="M32 19 C32 12 36 8 40 7" stroke="#5c3a21" stroke-width="3.5" stroke-linecap="round" fill="none"/>
      <path d="M34 15 C42 9 50 12 49 18 C43 21 37 19 34 15 Z" fill="url(#g-leaf)" stroke="#1b4332" stroke-width="1.5"/>
      <path d="M32 21 C24 16 12 20 12 34 C12 48 21 57 29 56 C31 56 32 54.5 32 54.5 C32 54.5 33 56 35 56 C43 57 52 48 52 34 C52 20 40 16 32 21 Z" fill="url(#g-apple)" stroke="#4a0808" stroke-width="2"/>
      <ellipse cx="23" cy="30" rx="4" ry="7" transform="rotate(-18 23 30)" fill="rgba(255,255,255,0.32)"/>
    </svg>`,

    cheese: `<svg viewBox="0 0 64 64" class="good-svg" aria-hidden="true">
      <defs>
        <linearGradient id="g-cheese-top" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffe66d"/>
          <stop offset="100%" stop-color="#f4a261"/>
        </linearGradient>
        <linearGradient id="g-cheese-side" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#f6bd3b"/>
          <stop offset="100%" stop-color="#c97b14"/>
        </linearGradient>
      </defs>
      <path d="M10 30 L52 16 C55 20 56 26 56 30 L10 34 Z" fill="url(#g-cheese-top)" stroke="#7c4700" stroke-width="2" stroke-linejoin="round"/>
      <path d="M10 30 L56 28 L56 48 C56 50 54 51 52 51 L12 51 C10 51 10 49 10 47 Z" fill="url(#g-cheese-side)" stroke="#7c4700" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="24" cy="40" r="4.5" fill="#b36508"/>
      <circle cx="42" cy="42" r="5.5" fill="#b36508"/>
      <circle cx="34" cy="33" r="2.8" fill="#b36508"/>
      <ellipse cx="37" cy="24" rx="4.5" ry="2.2" fill="#d98a1c"/>
      <circle cx="17" cy="46" r="2.2" fill="#b36508"/>
    </svg>`,

    bread: `<svg viewBox="0 0 64 64" class="good-svg" aria-hidden="true">
      <defs>
        <linearGradient id="g-bread" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#f3c677"/>
          <stop offset="55%" stop-color="#d48c3b"/>
          <stop offset="100%" stop-color="#8c4a12"/>
        </linearGradient>
      </defs>
      <path d="M9 40 C9 23 20 15 32 15 C44 15 55 23 55 40 C55 47 50 51 44 51 L20 51 C14 51 9 47 9 40 Z" fill="url(#g-bread)" stroke="#592c07" stroke-width="2.2"/>
      <path d="M21 22 C24 27 25 32 23 37" stroke="#7a3e0a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      <path d="M32 19 C35 25 36 31 34 37" stroke="#7a3e0a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      <path d="M43 22 C45 27 46 32 44 37" stroke="#7a3e0a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      <path d="M16 44 Q32 48 48 44" stroke="rgba(255,235,190,0.45)" stroke-width="2.5" stroke-linecap="round" fill="none"/>
    </svg>`,

    chicken: `<svg viewBox="0 0 64 64" class="good-svg" aria-hidden="true">
      <defs>
        <radialGradient id="g-chick" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#fff3d6"/>
          <stop offset="70%" stop-color="#e3c699"/>
          <stop offset="100%" stop-color="#b58d58"/>
        </radialGradient>
      </defs>
      <!-- Comb -->
      <path d="M25 16 C23 10 29 9 30 14 C32 8 38 10 36 16 C40 12 43 16 39 20 Z" fill="#e63946" stroke="#780000" stroke-width="1.5"/>
      <!-- Body -->
      <path d="M16 39 C16 27 22 18 31 18 C39 18 42 25 46 27 C52 29 55 24 56 26 C57 32 54 46 43 50 L24 50 C18 50 16 45 16 39 Z" fill="url(#g-chick)" stroke="#5c401d" stroke-width="2"/>
      <!-- Wing -->
      <path d="M27 33 C36 32 44 37 42 44 C36 46 28 43 27 33 Z" fill="#cfa974" stroke="#6e4d23" stroke-width="1.6"/>
      <!-- Beak & Wattle -->
      <path d="M20 26 L12 29 L20 32 Z" fill="#f77f00" stroke="#7c3f00" stroke-width="1.4" stroke-linejoin="round"/>
      <circle cx="20" cy="34" r="2.8" fill="#d62828"/>
      <!-- Eye -->
      <circle cx="24.5" cy="25" r="2.2" fill="#1a120b"/>
      <circle cx="25.2" cy="24.3" r="0.7" fill="#fff"/>
      <!-- Feet -->
      <path d="M29 50 L29 56 M26 56 L32 56 M38 50 L38 56 M35 56 L41 56" stroke="#e07a00" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`,

    pepper: `<svg viewBox="0 0 64 64" class="good-svg" aria-hidden="true">
      <defs>
        <linearGradient id="g-sack" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#c99a6b"/>
          <stop offset="100%" stop-color="#784b26"/>
        </linearGradient>
        <linearGradient id="g-chili" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ff4d4d"/>
          <stop offset="100%" stop-color="#9e0b0b"/>
        </linearGradient>
      </defs>
      <!-- Spice Sack -->
      <path d="M22 18 L42 18 L39 24 C48 28 51 40 47 50 C44 55 20 55 17 50 C13 40 16 28 25 24 Z" fill="url(#g-sack)" stroke="#3d220d" stroke-width="2"/>
      <path d="M23 23 Q32 27 41 23" stroke="#e6b95c" stroke-width="3" stroke-linecap="round" fill="none"/>
      <!-- Red Pepper Emblem -->
      <path d="M36 31 C40 35 39 45 27 47 C32 42 33 36 31 32 Z" fill="url(#g-chili)" stroke="#4a0404" stroke-width="1.6"/>
      <path d="M32 32 C31 29 33 27 36 28" stroke="#2d6a4f" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <!-- Peppercorns -->
      <circle cx="24" cy="44" r="2.2" fill="#2b1708"/>
      <circle cx="28" cy="49" r="2" fill="#2b1708"/>
      <circle cx="40" cy="48" r="2.2" fill="#2b1708"/>
    </svg>`,

    mead: `<svg viewBox="0 0 64 64" class="good-svg" aria-hidden="true">
      <defs>
        <linearGradient id="g-mead" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffd166"/>
          <stop offset="50%" stop-color="#d97706"/>
          <stop offset="100%" stop-color="#78350f"/>
        </linearGradient>
      </defs>
      <!-- Handle -->
      <path d="M43 26 C53 26 54 44 43 45" stroke="#5c2d0c" stroke-width="4.5" fill="none" stroke-linecap="round"/>
      <!-- Jug -->
      <rect x="25" y="10" width="14" height="6" rx="2" fill="#a16207" stroke="#451a03" stroke-width="1.8"/>
      <path d="M27 16 L37 16 L38 22 C46 26 48 39 44 50 C42 54 22 54 20 50 C16 39 18 26 26 22 Z" fill="url(#g-mead)" stroke="#451a03" stroke-width="2.2"/>
      <!-- Wax Seal & Honey Drop -->
      <circle cx="32" cy="37" r="7" fill="#b91c1c" stroke="#fcd34d" stroke-width="1.6"/>
      <path d="M32 33 C34 36 35 38 35 39.5 C35 41 33.6 42 32 42 C30.4 42 29 41 29 39.5 C29 38 30 36 32 33 Z" fill="#fde047"/>
      <ellipse cx="24" cy="33" rx="2.5" ry="6" transform="rotate(-12 24 33)" fill="rgba(255,255,255,0.28)"/>
    </svg>`,

    silk: `<svg viewBox="0 0 64 64" class="good-svg" aria-hidden="true">
      <defs>
        <linearGradient id="g-silk" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#e0aaff"/>
          <stop offset="48%" stop-color="#9d4edd"/>
          <stop offset="100%" stop-color="#4a148c"/>
        </linearGradient>
      </defs>
      <!-- Rolled Bolt of Royal Silk -->
      <path d="M12 24 C12 17 20 14 27 16 L50 25 C55 27 56 36 51 42 L34 52 C26 56 14 50 12 40 Z" fill="url(#g-silk)" stroke="#2c074d" stroke-width="2.2"/>
      <!-- Flowing Ribbon -->
      <path d="M14 42 C24 38 34 45 48 39" stroke="#ffd573" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M18 33 C28 29 38 36 50 30" stroke="rgba(255,255,255,0.35)" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <!-- End Spiral -->
      <ellipse cx="20" cy="24" rx="6" ry="8" fill="#5a189a" stroke="#ffd573" stroke-width="1.8"/>
      <ellipse cx="20" cy="24" rx="2.5" ry="3.5" fill="#c77dff"/>
    </svg>`,

    crossbow: `<svg viewBox="0 0 64 64" class="good-svg" aria-hidden="true">
      <defs>
        <linearGradient id="g-steel" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#e2e8f0"/>
          <stop offset="100%" stop-color="#64748b"/>
        </linearGradient>
        <linearGradient id="g-wood" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#b47441"/>
          <stop offset="100%" stop-color="#5c3317"/>
        </linearGradient>
      </defs>
      <!-- Bowstring -->
      <path d="M14 24 L31 41 L46 14" stroke="#f8fafc" stroke-width="1.8" fill="none"/>
      <!-- Steel Prod (Bow) -->
      <path d="M13 24 C21 11 35 10 47 14" stroke="url(#g-steel)" stroke-width="5" stroke-linecap="round" fill="none"/>
      <path d="M13 24 C21 11 35 10 47 14" stroke="#1e293b" stroke-width="1.2" stroke-linecap="round" fill="none"/>
      <!-- Wooden Stock -->
      <path d="M14 52 L44 22 L48 26 L20 56 Z" fill="url(#g-wood)" stroke="#301809" stroke-width="2" stroke-linejoin="round"/>
      <!-- Bolt Arrowhead -->
      <path d="M40 24 L53 11 M53 11 L45 12 M53 11 L52 19" stroke="#ffd573" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    </svg>`,
  };

  const UI_SVG = {
    coin: `<svg viewBox="0 0 24 24" class="ui-svg coin-svg" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#f5b82e" stroke="#996515" stroke-width="2"/>
      <circle cx="12" cy="12" r="7" fill="none" stroke="#ffe599" stroke-width="1.2"/>
      <path d="M12 7 L14.2 12 L12 17 L9.8 12 Z" fill="#fff2b2"/>
    </svg>`,
    sheriff: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M12 2 L14.8 7.5 L21 8.4 L16.5 12.8 L17.6 19 L12 16 L6.4 19 L7.5 12.8 L3 8.4 L9.2 7.5 Z" fill="#ffd573" stroke="#8a5a00" stroke-width="1.6" stroke-linejoin="round"/>
      <circle cx="12" cy="11.5" r="2.6" fill="#8a5a00"/>
    </svg>`,
    bag: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M8 6 L16 6 L14.5 9.5 C18.5 11 20 15.5 18.5 19.5 C17.5 21.5 6.5 21.5 5.5 19.5 C4 15.5 5.5 11 9.5 9.5 Z" fill="#8c5425" stroke="#ffd573" stroke-width="1.6"/>
      <path d="M9 9.5 Q12 11.5 15 9.5" stroke="#ffd573" stroke-width="2" fill="none"/>
    </svg>`,
    contraband: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M12 3 L21 19 L3 19 Z" fill="#c62828" stroke="#ffab91" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M12 9 L12 13.5 M12 16.2 L12 16.8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`,
    chat: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M4 5.5 C4 4.4 4.9 3.5 6 3.5 L18 3.5 C19.1 3.5 20 4.4 20 5.5 L20 14.5 C20 15.6 19.1 16.5 18 16.5 L9 16.5 L4.5 20.5 L5.2 16.5 C4.5 16.2 4 15.4 4 14.5 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    </svg>`,
    rules: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M4 5.5 C7 4 10 4.5 12 6 C14 4.5 17 4 20 5.5 L20 18.5 C17 17 14 17.5 12 19 C10 17.5 7 17 4 18.5 Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>
      <path d="M12 6 L12 19" stroke="currentColor" stroke-width="1.7"/>
    </svg>`,
    exit: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M14 4 L6 4 C4.9 4 4 4.9 4 6 L4 18 C4 19.1 4.9 20 6 20 L14 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      <path d="M10 12 L20 12 M16.5 8.5 L20 12 L16.5 15.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
    soundOn: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M4 9.5 L8.5 9.5 L14 5 L14 19 L8.5 14.5 L4 14.5 Z" fill="currentColor"/>
      <path d="M17 8.5 C18.8 10.3 18.8 13.7 17 15.5 M19.5 6 C22.5 9.2 22.5 14.8 19.5 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
    soundOff: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M4 9.5 L8.5 9.5 L14 5 L14 19 L8.5 14.5 L4 14.5 Z" fill="currentColor"/>
      <path d="M17 9 L22 15 M22 9 L17 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
    fullscreen: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M4 9 L4 4 L9 4 M15 4 L20 4 L20 9 M20 15 L20 20 L15 20 M9 20 L4 20 L4 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
    crown: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <path d="M3 17 L5 7 L10 12 L12 5 L14 12 L19 7 L21 17 Z" fill="#ffd573" stroke="#8a5a00" stroke-width="1.6" stroke-linejoin="round"/>
      <rect x="4" y="17.5" width="16" height="2.8" rx="1" fill="#e6b95c" stroke="#8a5a00" stroke-width="1.2"/>
    </svg>`,
    inspect: `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/>
      <path d="M16 16 L21 21" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
  };

  return {
    good(id, sizeClass = '') {
      const svg = GOODS_SVG[id] || '';
      return sizeClass ? `<span class="icon-wrap ${sizeClass}">${svg}</span>` : svg;
    },
    ui(name) {
      return UI_SVG[name] || '';
    },
  };
})();
