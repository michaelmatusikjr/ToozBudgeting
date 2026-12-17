# Hide all amounts (1.54.0, Dec 17)
Long-press (touch) or right-click (mouse) the Settings tab toggles it; stored per device (`deviceSet("hideAmounts")`).
- `js/hideamounts.js`: a MutationObserver wraps every `$` amount in text nodes in `span.amt-h`; hidden spans show the fixed text `$8,888` blurred by CSS, so digits and digit count never show. Real text lives in a WeakMap. aria-label/title amounts are masked too.
- Tap a hidden amount: it reveals (and the tap does not reach the control underneath); it re-hides after 5 s. Toggling the mode resets all reveals.
- 1.54.2: empty fields (placeholder 0.00) blurred too; banner is a bar at the top.
- 1.54.7: banner is sticky at the top; sticky bars dock below it via --bh (css/polish.css).
- Skipped on purpose: the keypad (`.dock-pad`) and inputs, so typed amounts stay visible. `.amount-input` fields show a blurred background placeholder until focused (css/polish.css).
- Pure helpers in `js/amounttext.js` (tests/hideamounts.test.mjs); browser check is step 15 of tests/browser/smoke.mjs.
