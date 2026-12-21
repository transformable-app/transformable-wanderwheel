# Wanderwheel App Store assets

Matches Relay's upload-folder organization, with Wanderwheel's existing mobile icon, real app screenshots, and light-theme palette: paper `#fcf8ee`, hero `#ffdfab`, rust `#a83f21`, ink `#2c352b`, orange `#ef8039`, and atlas green `#286144`.

- `Wanderwheel-1024.png`: opaque RGB icon copied from the existing mobile artwork at 1024 × 1024.
- `Header.png`: 5244 × 2950 RGB marketing artwork featuring the `01-today.png` app screen, Wanderwheel icon, and light-theme branding.
- `Search Results.png`: 3840 × 2560 RGB marketing artwork featuring the `02-itinerary.png` app screen, Wanderwheel icon, and light-theme branding.
- `en-US.md`: draft listing and review setup notes.
- `iPhone/`, `iPhone-6.3-inch/`, `iPad/`: real simulator captures; see each folder's README.

Regenerate `Wanderwheel-1024.png`, `Header.png`, and `Search Results.png` from the repository root with:

```sh
python3 appstore-assets/scripts/generate.py
```

Requires Python 3 and Pillow, plus macOS Georgia/Arial fonts.

## Actual captures

All screenshot folders contain real simulator captures of the installed app (light theme, demo-mode sample trip), 2026-12-19:

- `iPhone/` — 5 screens at 1320 × 2868 (iPhone 17 Pro Max)
- `iPhone-6.3-inch/` — 5 screens at 1206 × 2622 (iPhone 17 Pro)
- `iPad/` — 5 screens at 2064 × 2752 (iPad Pro 13-inch M5)

Screens: Today, Itinerary, Explore, Logbook, Profile. All RGB PNGs verified. Illustrative compositions remain in `illustrative-archive/` and must not be uploaded as screenshots.
