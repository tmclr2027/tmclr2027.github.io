# Symposium publication review

Status: website remains unpublished. The Cloudflare D1 database, Turnstile widget, and message Worker are configured. The GitHub repository is private; GitHub Pages has not been enabled.

## Site content to approve

- Website title: **International Symposium on Theory-motivated Child Language Research**; subtitle: **In Honor of Stephen Crain's 80th Birthday**.
- Date and location displayed: **15–16 May 2027**, **Zhejiang University**, Hangzhou, Zhejiang, China.
- Eight public pages: Home, About the symposium, Stephen Crain, Keynote speakers, Invited speakers, Program, Photos & messages, Contact.
- Photos: speaker portraits, Stephen Crain portrait, 19 Moments with Stephen gallery images, and local scenic backgrounds. These images will be publicly downloadable.
- Contact page includes the local organizing committee, volunteers, public profile links, and the email address **stmc2027@163.com**.
- Program currently says **TBA**.
- Public deployment contains about 58 files, about 24.4 MB. Working documents, alternate logo versions, and repository history are excluded.

## Message policy to approve

- Visitors submit a display name (2–80 characters) and a message (10–2000 characters), without registering.
- The visitor confirms that their name and message may appear publicly if approved. The form asks them not to submit private contact details.
- All submissions are saved in Cloudflare D1 as **pending**. Nothing appears publicly before approval.
- The administrator signs in with GitHub. The Worker checks the account's numeric GitHub ID before showing pending messages or allowing approval, rejection, or deletion.
- Anti-spam measures: Cloudflare Turnstile, a hidden form field, a limit of three submissions per hour per salted IP hash, and message size limits. Raw IP addresses are not stored in D1. Turnstile verification is performed on the server.
- Approved messages show the visitor's display name and message. Rejected and pending messages remain visible only to the administrator; the administrator may delete them.
- Cloudflare hosts the message backend and stores the submitted text. The GitHub Pages site hosts the public pages, photographs, and front-end code. No payment method or paid upgrade is required for the proposed setup.

## Before public launch

1. Confirmed URL: `https://tmclr2027.github.io`. The original `tmclr.github.io` name was unavailable; the organizer explicitly chose the current organization's address.
2. Obtain organizer approval for the exact site content and message policy above.
3. Cloudflare Worker and GitHub OAuth are configured; the administrator dashboard login has been verified. The repository is currently private and contains a review branch. Make it public and enable GitHub Pages only after content approval.
4. Test desktop and mobile layout, anonymous submissions from separate browsers, persistence, approve/reject/delete, and non-admin denial against the live services after publication.

