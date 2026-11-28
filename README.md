# RetirementServices — Operations Panel (portfolio demo)

**Live demo:** https://oscarsan93.github.io/pa-ops-panel-demo/

This is a clickable recreation of the internal operations panel I built and use every day as a 401(k) Participant Advisory associate.
The company name **RetirementServices** is fictional. Every person, plan, ticket and number is invented, and this repository contains none of my employer's code.

## The problem it solves
Every day, loans, hardship and in-service withdrawals, separations and rollovers have to be reviewed before the recordkeeper approves them.
One review touches 6–8 systems:
- the daily report
- the recordkeeper portal
- the admin portal
- ticketing
- e-signature
- the trustee portal
- file transfer
- Slack

Each review also applies dozens of rules: vesting, the maximum amount, employment status, routing numbers, W-4R withholding, RMD age, and the SLA.

## What you can try in the demo
| Section | What it shows |
|---|---|
| Start of day | The morning routine: open the work tabs, download the report, run the batch |
| Recordkeeper approvals | **Batch review**, one person at a time: ticket → data → rules → internal note → summary list. Click a row to read the note. There is also a single review and a hold list. |
| E-signature queue | Oldest first with a 24 h SLA. Full review of a signed form ending in "Corrections needed", then "Prepare for approver", which **stops before Send**. Approver-signed forms become trustee cases. |
| Participant | Look up a participant, then use a 4-step wizard that writes the right instructions email (EN/ES) and warns when the request doesn't match the participant's status |
| 📞 Calls today | Phone-call summaries matched to the participant, assigned only when the match is almost certain |
| Maintenance | Login check, playbook sync, run history |
| ⏸ Pause / ▶ Resume | When a call comes in, the run freezes exactly where it is and continues from the same step |
| PA Assistant | Chat about the rules. In the demo it gives fixed answers; the real one uses AI and can only run approved scripts. |

The demo's rules engine scores **200/200** against the answer key in [`requests_fake.csv`](requests_fake.csv). The same dataset feeds my other project, [401k-request-triage-bot](https://github.com/OscarSan93/401k-request-triage-bot).

## How the real tool is built (summary)
- **Automation:** Python + Playwright over Chrome DevTools Protocol, so it works inside the operator's own logged-in browser. It also uses REST APIs and the AWS CLI. In total it is about 75 scripts.
- **Documents:** PyMuPDF / pypdf read signed PDF forms (checkboxes, typed values, the W-4R page). pandas / openpyxl read the Excel reports.
- **Panel:** a local Python HTTP server plus HTML/CSS/JS. Background jobs run in process groups, which is how Pause and Resume work.
- **AI:** Claude Code as my pair programmer, and in headless mode for the in-panel assistant. Persistent memory holds 120+ business rules. Local Whisper handles bilingual voice dictation.
- **Safety by design:**
  - full SSNs are never shown;
  - passwords and bank account numbers are never typed by the automation;
  - nothing is approved or sent without a human;
  - customer emails are drafts only;
  - secrets live in the macOS Keychain.

## Credits
The Participant tab (lookup, email wizard, support fixes) and the Calls today view were designed by a teammate. I integrated them into the panel and extended them. This demo recreates those parts with fictional data too.

## Run locally
Open `index.html` in a browser. No build step or server is needed. `make_demo_data.py` rebuilds `data.js` from the CSV.

— Oscar Santiago · [LinkedIn](https://www.linkedin.com/in/oscar-santiago-garcia/)
