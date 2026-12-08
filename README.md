# MiniXS Playability

Public, zero-login hardware playability matrix and sanitized telemetry log viewer for **[MiniXS](https://github.com/Androtim/MiniXS)**.

## Calibration Standard
Every run listed on MiniXS Playability is collected automatically from official **MiniXS-Launcher** sessions — no accounts, no manual score entry, and no inflated synthetic numbers:

- **Official builds only** (verified `vX.Y.Z` / RC / test tags)
- **Frame Generation off** (`fg_mode = off`)
- **Verified in-world duration** (`>= 180s`, active VRAM footprint)
- **Sanitized log proof** attached when available

## Privacy & Clean-Room Design
- Zero login or user accounts; zero `install_id` or user identifiers exposed publicly.
- Zero media/screenshots hosted.
- All public logs served from `https://api.minixs.dev/playability/log/:id` are server-side scrubbed to remove local paths, user directories, emails, non-telemetry identifiers, and module hashes.

## Deployment
Zero-build static site (`index.html`, `styles.css`, `app.js`, `_headers`) ready for Cloudflare Pages with no build step required.

## License
GNU General Public License v3.0 or later ([LICENSE](./LICENSE)).
