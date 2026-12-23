# Career profiles

Each folder here is one career path. A profile tells job-radar which skills to look for, which job titles count, and which job boards to fetch.

| Profile | For |
|---|---|
| `software` | Software engineering. New grad and early career by default; `"level": "mid"` or `"senior"` in `config.local.json` (or `npm run setup`) for more experienced roles |
| `it` | IT support and systems administration: help desk, desktop support, IT technician, systems/network administrator, MSP |

Pick one with `"profile"` in `config.local.json` (`npm run setup` asks), or try one for a single run with `--profile <name>`. A one-off run writes to `out/<name>/`, so your own report is left alone.

## Files

```
profiles/<name>/
  profile.json     skills, title rules, scoring tweaks
  companies.json   job boards to fetch
```

### profile.json

| Key | What it does |
|---|---|
| `name`, `description` | Shown by `npm run profiles` and `npm run setup`. |
| `skills` | `{"name", "pattern", "core"}` list. `pattern` is a regular expression tested against lowercase text (in JSON, write `\\b` for `\b`). `core` skills count double in the resume score. Put alternatives in one pattern (`"vmware|hyper-?v"`) when knowing one of them is enough. |
| `alternatives` | Skill names where "X, Y or Z" in a posting means any one is enough (used for programming languages). |
| `gapPenalty` | Required skills that cost 10 points each when missing from the resume. |
| `bonus` | Up to 20 fit points: 20 if the posting mentions any `full` skill, else 10 per `partial` skill. `label` names it in reports. |
| `fieldTitle` | Regular expression for titles that clearly belong to this career. Other titles are kept only when the posting names 3 or more known skills. |
| `entryTitle` | Extra title words, as a regular expression, that mark an entry or early-career role. |
| `searchTerms` | Search words for Workday, SmartRecruiters and Oracle boards, which are searched instead of listed in full. |
| `defaults` | Default search rules: `includeTitle` / `excludeTitle` (plain text, matched from the start of a word: `recruit` also finds "recruiter"; end it with a space to match the whole word, so `intern ` skips "internal"), `includeTitleRe` / `excludeTitleRe` (regular expressions, useful for short words like `\\bit\\b`), `excludeText`, `maxYears`, `requireLevel` (drop postings that state no level or years), `maxTitleLevel` (1 drops "II" and up, 2 drops "III" and up). Any of these can be overridden in `config.local.json`. |

### companies.json

```json
{ "companies": [["Display name", "board type", "token"]] }
```

| Board type | Token | Example career page |
|---|---|---|
| `greenhouse` | board name | `boards.greenhouse.io/quora` → `quora` |
| `ashby` | board name | `jobs.ashbyhq.com/quora` → `quora` |
| `lever` | company name | `jobs.lever.co/acme` → `acme` |
| `workday` | `tenant.wdN/site` | `acme.wd5.myworkdayjobs.com/AcmeCareers` → `acme.wd5/AcmeCareers` |
| `smartrecruiters` | company id | `jobs.smartrecruiters.com/Acme1` → `Acme1` |
| `bamboohr` | subdomain | `acme.bamboohr.com/careers` → `acme` |
| `oracle` | `host/site` | `abcd.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1` → `abcd.fa.us2/CX_1` |
| `simplify` | categories, e.g. `Software,AI/ML/Data;days=30` | The [SimplifyJobs new-grad list](https://github.com/SimplifyJobs/New-Grad-Positions), a community list of entry-level postings from hundreds of companies, updated daily. Categories: Software, AI/ML/Data, Hardware, Product, Quant. `days` is how far back to look. `;list=owner/repo` reads another list in the same format, e.g. `;list=vanshb03/New-Grad-2027;days=30` (no categories there). |

Find a company's board by opening a posting on its careers page and looking at the address.

## Adding a profile

### The quick way: draft one with a local AI model

```bash
npm run new-profile -- nursing "Registered nurse jobs in hospitals and clinics, new grad to 3 years"
```

This needs [Ollama](https://ollama.com) with a small free model (`ollama pull llama3.2:3b`); it runs on your computer and nothing is sent anywhere. In a minute or two it drafts the skills and job titles, then checks every job board it suggests plus every board in the other profiles, and keeps the boards that answer and post matching titles right now. The result is marked `"draft": true`. Read it over (small models get things wrong), fix what's off, and delete the `"draft"` line.

Add more employers one at a time by pasting a link to any posting on their careers page:

```bash
npm run add-company -- nursing "https://acme.wd5.myworkdayjobs.com/AcmeCareers/job/..."
```

### By hand

1. Copy `software` (or the closest profile) to a new folder, e.g. `profiles/nursing`.
2. Edit `profile.json`: replace the skills, title rules and description.
3. Edit `companies.json`: list employers that hire for that career, on the board types above.
4. Check it: `npm run add-company -- <name> <careers page URL>` adds and tests one board at a time.
5. Try it: `npm run skills -- --profile nursing --resume path/to/resume.pdf`, then `npm run scan -- --profile nursing`.
6. Pull requests with new profiles are welcome.
