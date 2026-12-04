# Serula appearance system

Visual reference: https://github.com/simpsoka/zigzag (Apache-2.0), especially src/studio/theme.rs, chrome.rs, dock.rs and dialog.rs. Serula uses an original CSS/React implementation of the palette and spacing, not the upstream Rust application or AI features.

The appearance menu saves system/light/dark, standard/compact and 90/100/110/125/150% UI text scale locally. The desktop editor keeps the existing three-pane layout and mobile controls. Scale changes affect typography and key controls rather than the CAD coordinate system. Published visual-editor color overrides are no longer applied outside explicit design preview; published text, block content and workspace order remain available. No nesting or account data is changed.
