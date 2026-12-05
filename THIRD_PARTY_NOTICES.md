# Third-Party Notices

DarkModeJutsu is licensed under the MIT License ([LICENSE](LICENSE)). This project optionally fetches or interacts with the following third-party resources and open-source packages:

---

## 1. Dark Reader Site Configuration Data (Optional Sync)

- **Upstream Project:** [Dark Reader](https://github.com/darkreader/darkreader)
- **Upstream License:** MIT License (`https://github.com/darkreader/darkreader/blob/main/LICENSE`)
- **Usage:** When the user opts in to **Community Site Fixes**, DarkModeJutsu fetches Dark Reader's static `dynamic-theme-fixes.config` rules from jsDelivr (`v4.9.103`) and parses/sanitizes the CSS rules locally. DarkModeJutsu is an independent project and is not affiliated with or endorsed by Dark Reader.

---

## 2. Development & Build Tooling

- **Vite** (`vite`, MIT License) — Production bundler for extension entry points
- **CRXJS Vite Plugin** (`@crxjs/vite-plugin`, MIT License) — Chrome Manifest V3 build integration
- **pytest** (`pytest`, MIT License) — Manifest and bundle verification runner
