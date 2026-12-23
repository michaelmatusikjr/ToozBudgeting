// Our own drawings, for what Phosphor lacks. Same 256 grid and 16 line.
const line = 'fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"';

export default {
  "nail-polish": ["fingernail nail polish painting manicure pedicure nails salon beauty",
    `<rect class="w" x="56" y="112" width="144" height="112" rx="32"/><g ${line}><rect x="56" y="112" width="144" height="112" rx="32"/><path d="M96 112V88h64v24M104 88V32a8 8 0 0 1 8-8h32a8 8 0 0 1 8 8v56M88 144v32"/></g>`],
  "american-flag": ["american flag usa united states america patriotic july 4th military veteran",
    `<rect class="w" x="32" y="56" width="96" height="72"/><g ${line}><rect x="32" y="56" width="192" height="144" rx="8"/><path d="M128 56v72H32M128 92h96M32 164h192M128 128h96"/></g><path d="M60 80h.1M100 80h.1M80 92h.1M60 104h.1M100 104h.1" ${line}/>`],
};
