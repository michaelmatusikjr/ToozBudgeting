/**
 * What's new illustrations: small inline SVG scenes drawn only from the theme's own colors (ink, surface, line,
 * accent), so they follow every theme, custom ones included. Static markup; the motion is CSS (wn-art-*).
 */
const S = (body) => `<svg class="wn-art-svg" viewBox="0 0 240 150" aria-hidden="true">${body}</svg>`;

export const ART = {
  // Coins leave Ready to Assign and land in a goal whose ring fills.
  fundGoals: S(`
    <rect class="sf" x="18" y="46" width="78" height="58" rx="10"/>
    <path class="k" d="M30 62h40M30 74h26"/>
    <g class="ac"><rect x="30" y="84" width="54" height="10" rx="5"/></g>
    <path class="k dash" d="M102 76c22-26 44-26 62-8"/>
    <circle class="sf" cx="186" cy="80" r="34"/>
    <circle class="k" cx="186" cy="80" r="21"/>
    <circle class="ring" cx="186" cy="80" r="34" pathLength="100"/>
    <circle class="ac" cx="186" cy="80" r="7"/>
    <g class="ac coin c1"><circle cx="104" cy="74" r="6"/></g>
    <g class="ac coin c2"><circle cx="104" cy="74" r="6"/></g>
    <g class="ac coin c3"><circle cx="104" cy="74" r="6"/></g>`),
  // The pad's Done key commits the amount; the card behind stays open.
  padDone: S(`
    <rect class="sf" x="34" y="10" width="172" height="58" rx="12"/>
    <path class="k" d="M48 26h40"/>
    <rect class="wa" x="48" y="36" width="144" height="22" rx="7"/>
    <path class="k" d="M58 47h34"/>
    <path class="okmark" d="M172 47l5 5 9-10"/>
    <g class="keys">${[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect class="sf" x="${34 + c * 44}" y="${76 + r * 20}" width="40" height="16" rx="5"/>`).join("")).join("")}</g>
    <rect class="sf" x="34" y="136" width="84" height="12" rx="5"/>
    <rect class="ac done" x="122" y="136" width="84" height="12" rx="5"/>`),
  // Two buttons under one header; the explanation waits behind the ⓘ.
  calmSettings: S(`
    <path class="k" d="M30 34h56"/>
    <circle class="k" cx="100" cy="34" r="7"/><path class="k" d="M100 32.5v5"/><circle class="ac" cx="100" cy="29.6" r="1.1"/>
    <rect class="ac" x="30" y="50" width="86" height="26" rx="8"/>
    <rect class="sf" x="124" y="50" width="86" height="26" rx="8"/>
    <path class="k" d="M145 63h44"/>
    <path class="ink2" d="M51 63h44"/>
    <g class="bubble"><rect class="sf" x="96" y="88" width="114" height="46" rx="10"/><path class="sf" d="M104 89l-4-9 12 9"/>
    <path class="k" d="M108 104h86M108 118h60"/></g>`),
  // Ticked payees, and Merge floating above the tab bar.
  floatMerge: S(`
    ${[0, 1, 2, 3].map((i) => `<rect class="sf" x="24" y="${10 + i * 26}" width="192" height="22" rx="6"/>
    <rect class="${i === 1 || i === 2 ? "ac" : "sf"}" x="32" y="${16 + i * 26}" width="10" height="10" rx="3"/>
    <path class="k" d="M50 ${21 + i * 26}h${70 - i * 8}"/>`).join("")}
    <g class="float"><rect class="ac" x="70" y="116" width="120" height="24" rx="12"/><path class="ink2" d="M96 128h68"/></g>`),
  // Default for any page without its own scene: envelopes, a bill and a sparkle.
  spot: S(`
    <g transform="translate(48 22) scale(1.5)">
    <rect class="sf" x="14" y="26" width="44" height="32" rx="5"/><path class="k" d="M15 28.5 36 43l21-14.5"/>
    <rect class="wa" x="40" y="20" width="44" height="32" rx="5"/><rect class="sfl" x="40" y="20" width="44" height="32" rx="5"/><path class="k" d="M41 22.5 62 37l21-14.5"/>
    <path class="k" d="M47 20v-9h30v9"/><rect class="ac" x="56.5" y="13.5" width="11" height="4" rx="2"/>
    <path class="ac twinkle" d="M22 10l1.6 4.2 4.2 1.6-4.2 1.6L22 21.6l-1.6-4.2-4.2-1.6 4.2-1.6z"/>
    <circle class="ac" cx="88" cy="62" r="2.4"/></g>`),
};
