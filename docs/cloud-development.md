# Review the built Clever Cat Company portfolio

Start at the root of a fresh checkout of the selected `EazyPhe/clevercatcompany.com` revision. Record the full commit and any working-tree changes. Use an isolated branch when preparing a patch. A push to `main` triggers the existing Pages workflow.

## Prepare

Use Git and a Node 22 runtime compatible with the lockfile. The Windows pilot used Node 22.23.5 and npm 10.9.9. Run each command only after the preceding one succeeds.

```sh
git rev-parse HEAD
git status --short --branch
node -e "const [major, minor] = process.versions.node.split('.').map(Number); if (major !== 22 || minor < 20) throw Error('Use Node 22.20 or later in the 22.x line')"
npm --version
npm ci --no-audit --no-fund
npm run check
npm run build
npm exec -- playwright install --only-shell chromium
npm run review
```

`npm ci` installs from the committed lockfile. Use `npm install` when maintaining dependencies. Browser installation uses the version selected by the locked Playwright package. On Linux, provision Playwright's Chromium system libraries in the environment setup if the launcher reports missing libraries. Dependency and browser downloads need network access during preparation. The reviews use isolated Chromium contexts and loopback HTTP.

## Preview and evidence

The review starts the existing Astro preview on `127.0.0.1:4371`, waits for `/work/`, and checks the bytes of every served HTML page against the local build manifest. It closes its own preview when the cases finish. Set `W1_PORT` to another available loopback port if needed. To browse the same `dist/` yourself, run the following command and open <http://127.0.0.1:4372/work/>. Stop the foreground server with Ctrl+C.

```sh
npm run preview -- --host 127.0.0.1 --port 4372
```

Each run prints the path to a new directory under `docs/review/w1-runs/`. It contains the source revision, working-tree state, a SHA-256 manifest for `dist/`, the browser version, a Playwright JSON report, and hashes for required captures and the internal link report. Keep these files with the review. They are outside the public build.

| Case | Visitor behavior |
| --- | --- |
| CC-01 | Desktop and 360 × 800 phone navigation, keyboard order, menu open and close, and navigation to Work |
| CC-02 | Software and connected-device filters, selected counts, filtered URL reload, and reset |
| CC-03 | Portfolio cards, three detail routes, their maturity labels and scope limitations |
| CC-04 | Contact link destination and subject, readable fallback, and static privacy behavior |
| CC-05 | Internal page and fragment destinations from every built page, HTTP 404, and recovery to Work |
| CC-06 | 768 × 1024 tablet home, narrow layout across all routes, primary navigation, and reduced motion |

A full pass requires six distinct cases discovered, executed, and passed, zero skipped, and the expected evidence files. A case failure retains its first screenshot and Playwright trace in the run directory. For one diagnostic, use a case ID such as `npm run review -- CC-04`. Its receipt identifies it as a single-case diagnostic. The browser inspects email links without activating them.

For a Cloud run, also record the actual environment identifier, checkout SHA, runtime versions, and the private preview URL if available. The ATLAS pilot uses a local preview. The production domain and GitHub Pages workflow are independent of this review.
