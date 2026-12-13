# Promptfoo Studio

**Promptfoo Studio** is a high-performance, real-time local-first workbench and evaluation UI for LLM applications, red-teaming, prompt iteration, and assertions testing. Built with a **Linear / Vercel-inspired quiet monochrome chrome** aesthetic and sharp semantic evaluation states, Promptfoo Studio gives engineers complete control over multi-model benchmarking and security guardrail scanning.

---

## Key Features

- **All Google Gemini API Models & Custom Endpoints**: Native integration with all Google Gemini models (Flash, Pro, Ultra, Thinking, Imagen, Audio, Decisions, Live API) plus OpenAI-compatible gateway endpoints (OpenRouter, Groq, Together, vLLM, Ollama).
- **Sub-Tab Architecture**: Seamlessly switch between **Results Matrix**, **Prompts**, and **Models & Assertions** without leaving the evaluation flow.
- **Dual View Modes (Table | Cards)**: Switch between a dense spreadsheet evaluation table (`38–44px` compact rows with quick actions) and a rich card grid.
- **Inline Editing & Quick Actions**: Edit test variables, expected outputs, and assertion rules directly inside the matrix rows without popup modals.
- **Command Palette & Keyboard Navigation**: Press `Cmd+K` / `Ctrl+K` for instant fuzzy action search, or use Vim-style keyboard shortcuts (`J`/`K` navigation, `Enter` inspect, `E` edit, `X` delete, `R` run, `F` expand).
- **Advanced Diff Viewer**: Compare model outputs side-by-side or unified word-level diffs with automatic JSON formatting and copy support.
- **Red-Team Security Scanner**: Automatically probe models against Promptfoo security, access control, trust & safety, and brand & legal plugins with live vulnerability reports.
- **Analytics & Cost Tracking**: Real-time charts for pass rates, latency distributions, token usage, and cost estimation per model.
- **YAML Config Sync**: Live bi-directional `promptfoo.yaml` config generation and CLI export for seamless CLI and CI/CD integration.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, DiffLib.
- **Backend**: Node.js, Express, TypeScript (`server.ts` with Vite middleware).
- **AI Integration**: `@google/genai` TypeScript SDK for model catalog synchronization and AI-powered test case generation.

---

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run the development server:
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000` in your browser.
