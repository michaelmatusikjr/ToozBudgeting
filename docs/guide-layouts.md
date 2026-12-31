# Guide Start layouts

- Dec 31, 2.74.0 (Mickey picked from mockups): Start has its own layout in four looks (`js/guided/layouts.js`, `css/guide-layouts.css`): ledger (Atelier), statement (Private bank), mosaic (Liquid glass), pocket (Card stack). Instrument keeps the standard one. No picker. Tiles are styled by `data-tile`, so a new Start tile needs a place in the mosaic and a pocket color.
- Dec 31 (Mickey approved mockups): Start has one pin between Full app and Settings in place of the store row and "I'm at a store". It lights in the look's color where stores are saved and opens the `stores` screen.
- Dec 31: Card stack's Start has Look and Plan headings (Mickey couldn't tell why the groups were apart without them).
- Dec 31, 2.78.0 (Mickey: "Build them all"): each look has a big opening on Start (`js/guided/opening.js`): cards into the pocket (Card stack), a drop splitting into tiles (Glass), power-on and count-up (Instrument), a gold pen (Atelier), unfolding statement (Private bank). Plays once per launch and when a look is picked, which now lands on Start. A tap ends it and does nothing else; reduced motion skips it. Browser check: `tests/browser/openings.mjs`.
- Dec 31: mosaic tiles centre their contents and grow with screen height; screens under 740px tighten every look. Checked 320x568 to 440x860; only the smallest scroll.
