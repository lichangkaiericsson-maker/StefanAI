<div align="center">

# StefanAI

**AI-native Desktop Agent Platform for macOS**

[![Version](https://img.shields.io/badge/version-0.8.3-blue)](https://github.com/lichangkaiericsson-maker/StefanAI/releases)
[![Platform](https://img.shields.io/badge/platform-macOS%2010.15+-lightgrey)](https://github.com/lichangkaiericsson-maker/StefanAI/releases)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

</div>

---

## Overview

**StefanAI** is an AI-native desktop agent platform built on Electron, designed to bridge the gap between AI models and real development workflows. Instead of switching between terminals, browsers, and AI chat windows, StefanAI provides a unified intelligent workspace where AI agents can directly observe, interact with, and verify your work.

The platform ships with a built-in **SpectrAI Remote** PWA client, allowing you to monitor and interact with your AI agent sessions from any mobile device — no extra setup required.

---

## Key Features

### 🤖 AI Agent Workspace
- Full-featured AI agent desktop environment powered by Electron
- Seamless integration with multiple AI model providers
- Real-time streaming responses and tool-call visualization
- Persistent session management with cross-session memory

### 📸 Visual Verify System (`/verify`)
- One-command visual verification of any running project
- Auto-detects project type (Web / Electron) and starts it automatically
- Screenshots the live UI and uploads to cloud for mobile viewing
- Returns a Markdown image link renderable on any device
- Supports custom `.spectrai/verify.json` configuration per project

### 🧠 Built-in Skill Library
StefanAI ships with curated, production-grade skills:

| Skill | Description |
|-------|-------------|
| **karpathy-guidelines** | Behavioral guidelines to reduce common LLM coding mistakes — think before coding, simplicity first, surgical changes, goal-driven execution |
| **ui-ux-pro-max** | Comprehensive UI/UX design intelligence: 50+ styles, 161 color palettes, 57 font pairings, 99 UX guidelines, 25 chart types across 10 tech stacks |
| **verify** | Auto-launch, screenshot, and upload your project UI for remote visual verification |

### 📱 SpectrAI Remote (PWA)
- Mobile-first PWA client for remote session monitoring
- Real-time sync with the desktop agent
- Token-authenticated secure connection
- Works on any modern mobile browser — no app store install needed

### 🛠 Verify Tool Suite
- `verify.mjs` — Orchestrates the full verify pipeline
- `verify-detect.mjs` — Auto-detects project type and start command
- `verify-capture.mjs` — Launches and screenshots the target app via Chrome DevTools Protocol (CDP)
- `share-file.mjs` — Uploads screenshots to cloud and returns a shareable URL

---

## Architecture

```
StefanAI.app/
├── Contents/
│   ├── MacOS/                    # Electron native binary
│   ├── Frameworks/               # Electron framework (Chromium)
│   └── Resources/
│       ├── app.asar              # Bundled Electron app (main process + renderer)
│       ├── builtin-skills/       # Pre-packaged Agent skills
│       │   ├── karpathy-guidelines/   # LLM coding guidelines
│       │   ├── ui-ux-pro-max/         # UI/UX design intelligence
│       │   └── verify/               # Visual verification skill
│       ├── tools/                # Node.js tool scripts
│       │   ├── verify.mjs        # Main verify orchestrator
│       │   ├── verify-detect.mjs # Project type auto-detection
│       │   ├── verify-capture.mjs# CDP-based screenshot capture
│       │   └── share-file.mjs    # Cloud upload & URL sharing
│       └── web-client/           # SpectrAI Remote PWA
│           ├── index.html
│           └── assets/
```

---

## Requirements

| Requirement | Version |
|-------------|---------|
| **macOS** | 10.15 (Catalina) or later |
| **Architecture** | Apple Silicon (arm64) or Intel (x64) |
| **Node.js** | 18+ (for verify tools) |

---

## Installation

1. Download the latest `StefanAI-mac.zip` from [Releases](https://github.com/lichangkaiericsson-maker/StefanAI/releases)
2. Unzip and move `StefanAI.app` to `/Applications`
3. Launch StefanAI and sign in

### First Launch (Security Warning)

macOS may show a security warning since the app is not yet notarized. To bypass:

**Option 1 — Right-click to open:**
1. Right-click `StefanAI.app` in Finder
2. Select **Open** from context menu
3. Click **Open** in the confirmation dialog

**Option 2 — Terminal:**
```bash
xattr -cr /Applications/StefanAI.app
```

---

## Using the Verify Skill

The `/verify` skill lets your AI agent visually confirm what it built:

```bash
# Basic usage (inside a project directory)
node "$SPECTRAI_TOOLS_DIR/verify.mjs"

# Skip auto-start (if project is already running)
node "$SPECTRAI_TOOLS_DIR/verify.mjs" --skip-start

# Specify a different project path
node "$SPECTRAI_TOOLS_DIR/verify.mjs" --project apps/web

# Increase timeout for large projects
node "$SPECTRAI_TOOLS_DIR/verify.mjs" --timeout 180000
```

### Custom Project Configuration

Create `.spectrai/verify.json` in your project root:

```json
{
  "type": "web",
  "startCmd": "npm run dev",
  "url": "http://localhost:5173",
  "cdpPort": 9222,
  "readyWhen": "port:5173",
  "viewport": { "w": 1280, "h": 800 }
}
```

---

## Built-in Skills

### karpathy-guidelines

Practical coding guidelines derived from Andrej Karpathy's observations on LLM coding pitfalls:

1. **Think Before Coding** — State assumptions, surface tradeoffs, ask when uncertain
2. **Simplicity First** — Minimum code that solves the problem, nothing speculative
3. **Surgical Changes** — Touch only what you must, match existing style
4. **Goal-Driven Execution** — Define verifiable success criteria, loop until verified

### ui-ux-pro-max

A comprehensive design intelligence system with:
- **50+ UI styles** (glassmorphism, claymorphism, neumorphism, brutalism, minimalism...)
- **161 curated color palettes** by product type and industry
- **57 font pairings** with heading/body personality matching
- **99 UX guidelines** across 10 priority categories
- **25 chart types** with library recommendations
- **10 tech stacks**: React, Next.js, Vue, Svelte, SwiftUI, React Native, Flutter, Tailwind, shadcn/ui, HTML/CSS

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Desktop shell | Electron |
| App bundler | app.asar |
| Web client | Vite + PWA |
| AI integration | Multi-provider (Anthropic, Google, OpenAI) |
| Screenshot | Chrome DevTools Protocol (CDP) |
| Skills system | Markdown-based SKILL.md format |
| Auto-update | electron-updater (generic provider) |

---

## License

MIT © 2026 StefanAI
