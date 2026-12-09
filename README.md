# CodePules

AI-powered classroom assessment platform. A teacher turns a PDF or chapter text into a proctored,
auto-graded exam with MCQ, fill-in-the-blank, short answer and coding questions, runs it live, and
reviews class analytics. Students join with a 6-digit code.

**Stack:** Node.js, Express, WebSockets (`ws`), PostgreSQL, vanilla JS front end (no build step).

## Run it on your computer

1. Install **Node.js 18+** (`node -v`) and **PostgreSQL** (https://www.postgresql.org/download/).
2. Create the database:
   ```
   createdb codepules
   ```
   (Windows: open "SQL Shell (psql)" and run `CREATE DATABASE codepules;`)
3. Set up the project:
   ```
   npm install
   cp .env.example .env        # Windows: copy .env.example .env
   ```
   Open `.env` and set `DATABASE_URL` to match your Postgres user and password, and set `JWT_SECRET`
   to a long random string. Tables are created automatically on first start.
4. Start:
   ```
   npm start
   ```
   Open http://localhost:3000
5. Optional check: with the server running, open a second terminal and run `npm test`.

**Using it with other devices on the same Wi-Fi:** find your computer's local IP (for example
`192.168.1.20`), and students open `http://192.168.1.20:3000` on their phones.

## How to demo

1. Teacher tab: create an account, open **Create**, click "Use sample chapter", **Generate questions**.
2. **Review**: edit questions, set the time limit, **Publish session** to get a code.
3. Student tab (or phone): **Student**, enter a name and the code, take the exam.
4. Back in the teacher tab: **Live sessions** updates in real time (answers, integrity score, leaderboard),
   **Analytics** shows distribution, weak questions, follow-up quiz generation and code similarity.

## Features and where they live

| Feature | Where |
|---|---|
| PDF or text to questions | `lib/gen.js` (AI when a key is set, rule-based otherwise), PDF text read in the browser |
| Teacher review and edit | `public/index.html`, Review view |
| Live sessions over WebSockets | `server.js` (`/ws`), reconnects automatically |
| Server-side grading | `lib/grader.js`; answers never reach the student's browser before submitting |
| Code execution | `lib/runner.js` |
| Anti-cheat | paste/copy block, tab and fullscreen logging, typing-burst detection, per-student shuffling, integrity score |
| Analytics and code similarity | Analytics view |
| Student history, practice mode, "Why was I wrong?" hints | Student side |
| Teacher accounts | email and password (bcrypt), signed 7-day tokens |

## Turn on real AI question generation

Put a free API key in `.env`:
```
GEMINI_API_KEY=your-gemini-key-here
GEMINI_MODEL=gemini-3.5-flash-lite
```
(Or use `GROQ_API_KEY` / `ANTHROPIC_API_KEY`, or paste a key directly in the Create page.)
Restart. The Create page shows the AI status and tracks per-account limits (`FREE_AI_LIMIT=3` free AI generations, `MAX_GEN_PROMPTS=10` total generation prompts, `5`–`40` questions per prompt). If AI is unavailable or the free AI limit is reached, the server falls back to the built-in rule-based generator.

## Add Judge0 later (Python, C++, Java)

Coding questions currently run JavaScript in an isolated worker thread (empty environment, memory limit,
time limit). `run()` in `lib/runner.js` is the single extension point: add a `lang` to the question and
call Judge0 there for non-JavaScript languages. Prefer Judge0 for real classes, because Node's `vm` is not
a hardened sandbox.

## Honest limits

- Anti-cheat is deterrence plus evidence for the teacher, not a guarantee. A student can still use a second device.
- Student history is stored per device (attempt ids in the browser), since students have no accounts.
- Student attempts are identified by name within a session. A second student typing the same name resumes the first one's attempt.

## Deploying live (Render + Neon / Postgres)

1. Push this repo to GitHub (`.env`, `data/`, and `node_modules/` are ignored by `.gitignore`).
2. Create a free PostgreSQL database on [Neon](https://neon.tech) or Render Postgres and copy its `DATABASE_URL`.
3. Create a Web Service on [Render](https://render.com) connected to your GitHub repo (it can use [render.yaml](render.yaml) automatically) with:
   - `Build Command`: `npm install`
   - `Start Command`: `npm start`
   - `Health Check Path`: `/api/health`
   - Environment variables: `USE_PGLITE=false`, `PGSSL=true`, `DATABASE_URL=<your-postgres-url>`, `JWT_SECRET=<random-hex>`, `GEMINI_API_KEY=<your-key>`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `FREE_AI_LIMIT=3`, `MAX_GEN_PROMPTS=10`.
