# Quick Discord Share

A Tampermonkey userscript that adds a one-click "Send to Discord" button to every tweet on **x.com** / **twitter.com**. Hover the button to pick from multiple preset channels, click it to send to your default.

![button placement: reply, repost, like, bookmark, discord, share]

DEMO:


https://github.com/user-attachments/assets/14fec121-1f75-47e6-a9cf-3e27efdd9e04



---

## ⚠️ Read this first — you can get your Discord account banned

This script sends messages to Discord using **your personal user token**, not a webhook or bot. Automating a user account is commonly called *selfbotting* and it **violates Discord's Terms of Service**. Discord can suspend or ban your account for this, with no warning and no appeal, on any server — including your own private one.

- The ban risk for a low-volume "click-to-share" workflow is probably small, but it is **not zero**.
- Your user token is stored locally in Tampermonkey's storage (plaintext on disk). Anyone with access to your browser profile can read it and fully impersonate you. Treat your browser profile like you'd treat a password manager.
- If you change your Discord password or log out everywhere, your token rotates — you'll need to grab the new one.
- If you're nervous about any of this, **use a Discord bot or webhook instead**. This script doesn't support those (by design — the whole point is posting *as you*).

By installing this script you accept that risk. There is no warranty. Do not use it for mass automation, bulk messaging, raiding, or anything else that looks like a bot — that is what actually gets detected and banned.

---

## What it does

- Injects a small Discord icon into the action row of every tweet (next to the bookmark/share buttons).
- **Click** → sends the tweet URL to your default channel.
- **Hover** → popover opens with every preset channel. Click a row to send there.
- Floating settings gear in the top-right lets you manage your token, channels, and message template.
- Settings persist across page loads via Tampermonkey's storage.

## Install

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Open [`twitter-to-discord.user.js`](./twitter-to-discord.user.js) in your browser — click the "Raw" button on GitHub. Tampermonkey will prompt to install.
3. Open [x.com](https://x.com) — you should see a `⚙ Discord` pill in the top-right.

## Setup

### 1. Get your Discord user token

1. Open [discord.com](https://discord.com/channels/@me) in your browser (the desktop app has DevTools disabled).
2. F12 → **Network** tab → filter for `api`.
3. Ctrl+R to reload Discord.
4. Click any request to `discord.com/api/...` (e.g. `/users/@me`, `/science`).
5. Right pane → **Headers** → scroll to **Request Headers** → find `authorization:`.
6. Copy the value — no `Bearer` or `Bot` prefix. It looks like `MTIzNDU2Nzg5.GaBcDe.fGh...`.

### 2. Get a channel ID

1. Discord → **User Settings → Advanced → Developer Mode: ON**.
2. Right-click any channel → **Copy Channel ID**.

### 3. Configure

1. On Twitter, click the `⚙ Discord` pill top-right.
2. Paste your **user token**.
3. Click **+ Add channel**, give it a name and paste the channel ID. Mark one as default with the radio button.
4. (Optional) Edit **Message template** — `{url}` and `{author}` are substituted. Default is just `{url}`.
5. **Save**. Click **Test default** to verify it sends successfully.

## Usage

- Click the Discord icon on any tweet → sends to the default channel.
- Hover the icon → picker opens → click a channel → sends there.
- Escape / click outside closes the picker.

## Development (live reload)

If you want to hack on the script, there's a dev workflow so you don't have to reinstall on every change:

1. Install [`loader.user.js`](./loader.user.js) instead of the main script (it `@require`s the file from a local HTTP server).
2. Double-click `start-dev.bat` (needs Python or Node's `npx` on PATH). It serves this folder on `http://127.0.0.1:8765` with no-cache headers.
3. Tampermonkey → Settings → **Config mode: Advanced** → **Externals → Update Interval: Always**.
4. Edit `twitter-to-discord.user.js` → save → F5 the Twitter tab → changes apply.

The dev server reads the file from disk on every request, so no restart is needed while editing.

## Troubleshooting

- **Button doesn't appear**: Tampermonkey disabled? Script enabled in the dashboard? Reload the tab. Check DevTools console for errors.
- **"HTTP 401: ... invalid token"**: Token is wrong or was rotated. Grab it again.
- **"HTTP 403: Missing Access"**: Your account can't post in that channel (no permission, not a member, etc.).
- **"HTTP 404"**: Channel ID is wrong.
- **"HTTP 429: rate limited"**: You clicked too fast. Slow down.
- **Hover popover flickers or sticks**: Report an issue with your browser + Tampermonkey version.

## License

MIT. This is a personal utility — no support, no guarantees. You are responsible for how you use it.
