# TMCLR launch draft

The `public/` directory is the curated eight-page Symposium website. It excludes working documents, alternate images and local tooling. The GitHub Actions workflow publishes `public/` whenever the public `main` branch changes. For now, this draft is held on a `review` branch in the private `tmclr2027/tmclr2027.github.io` repository. Do not make it public until the organizers approve `PUBLICATION_REVIEW.md`.

The approved free Cloudflare setup is already configured: D1 `tmclr-messages` stores submitted messages as pending; the Turnstile widget is limited to `tmclr2027.github.io`; the Worker runs at `https://tmclr-messages.stmc2027.workers.dev` with a D1 binding and private secrets. The GitHub OAuth app has been configured, and administrator sign-in has been verified. `public/messages-config.js` contains only the public Worker URL and public Turnstile site key.

After final publication approval, make the repository public, publish the reviewed files on `main`, select GitHub Actions as the Pages source, and test the live site on desktop and mobile. Test anonymous submissions from two browsers, persistence, pending status, approval, rejection, deletion and non-admin denial. The administrator dashboard is at the Worker's `/admin` route.

For future website edits, change files in `public/`, review them, and push to `main`; GitHub Actions deploys the website automatically. Worker backend edits require a separate Cloudflare deployment. Keep `GITHUB_CLIENT_SECRET`, `TURNSTILE_SECRET`, `SESSION_SECRET` and `IP_HASH_SECRET` only as Cloudflare Worker secrets. Never commit their values or add a payment method or paid upgrade without approval.

`prepare.ps1` made the initial allowlisted copy from the working site. Running it again replaces `public/tribute.html` and `public/styles.css`, including message board additions. Make future changes directly in `public/`.
