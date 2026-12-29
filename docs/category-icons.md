# Category drawings

- **1.75.0 (Dec 22).** Mickey chose a pick-from-a-library picker over auto-swapping emojis or guessing from the name. The category forms have a Drawing row; the choice is saved as `icon` on the category (names unchanged, no migration). `nameArt` (`js/art.js`) draws it in place of the name's leading emoji wherever a label is that category's name; plain text places keep the typed name.
- Library: 175 Phosphor duotone icons (MIT, `js/icons/LICENSE.txt`) in `js/icons/set*.js` as `name: [search words, SVG]`. To add one, copy its duotone path into a set (keep each file under 30 KB) and mark the wash path `class="w"`.
- **2.10.0 (Dec 23).** Mick asked for more, plus nail polish and the American flag. More Phosphor icons in `js/icons/set5.js` on, and our own two in `js/icons/custom.js`.
- **2.52.6 (Dec 29).** The drawing also shows when an emoji-leading category name follows other words ("Approve 🎁 Gifts"): `insideArt`, used by `setText`.
