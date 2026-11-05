# Emoji rendering

The app defaults to the Apple artwork in `emoji-datasource-apple` 16.0.0
(Emoji 16.0 / macOS 15.5). All 3,783 entries with Apple images, including skin
variations, are available in the searchable, categorized picker. The sprite
sheet is bundled locally by Vite; rendering does not require a CDN or network.

`src/emoji.ts` indexes the package data, including unqualified Unicode forms.
`Emoji` renders a single entry; `EmojiText` preserves text and replaces recognized
emoji sequences with artwork. Unknown sequences remain readable as Unicode.
Native text inputs and OS notifications retain system rendering; sent messages
remain Unicode rather than image attachments.

The composer supports the complete catalog for both platforms. Messenger's
reaction picker uses the same catalog. Zalo's reaction picker remains limited
to the reactions supported by its connector. These are static Apple images;
animated Zalo expressions and stickers are separate resources.

Skin-tone variants share one picker cell. A regular click selects the displayed
variant; holding for 450 ms opens the available variants. Right-click or
Alt+ArrowDown provides the same choice. The selected variant replaces that
emoji's default and is remembered locally per emoji family, including in recent
choices. Dragging/scrolling cancels a pending hold. Escape dismisses the variant
panel and returns focus to the original cell.

Upstream: https://github.com/iamcal/emoji-data

The package's code/data license is MIT. The upstream README separately states
that Apple images are copyright Apple Inc. and are not licensed for commercial
usage. Installing the package does not grant commercial rights to that artwork.
The bundled notice preserves the package's MIT notice and the artwork attribution.
