# RECON AI

**Read a codebase like a map.** Point RECON AI at a GitHub repo, ZIP, folder or APK and get an architecture map, ranked key files and a security scan.

Free and open source. No account needed. **Live:** https://recona1.vercel.app

## What it does

- Imports a public GitHub repo, ZIP, local folder, APK or EXE and reads it in your browser
- Ranks the files worth reading first and draws the import graph in 2D and 3D
- Scans for hardcoded secrets, risky Android permissions and dependency advisories
- Explains the project in plain English with your own AI key, or a local model through Ollama
- Exports Markdown, JSON or a printable report

## Run it

```bash
git clone https://github.com/K1ngBronxo/RECON-AI.git
cd RECON-AI
npm install
npm run dev
```

Add an AI provider key in the app's settings if you want AI answers. Everything else works without one.

## Optional sign-in

Sign-in only keeps your history across devices and lets you create share links. To turn it on, create a [Supabase](https://supabase.com) project, run `SCHEMA.sql` in it, and copy `.env.example` to `.env.local` with your project's URL and keys. Without those variables the app works fully and hides sign-in.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local development server |
| `npm test` | Tests |
| `npm run typecheck` | Type check the app and the API |
| `npm run build` | Production build |

## Layout

- `index.html`, `src/landing/`: the static landing page
- `app.html`, `src/`: the React app
- `api/`: two Vercel functions, dependency advisories and share links

## Privacy

Your files are read in your browser. When you ask the AI a question, excerpts go to the provider you chose.

## Licence

Apache 2.0. See [LICENSE](LICENSE).
