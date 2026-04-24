// ==UserScript==
// @name         Twitter to Discord (dev loader)
// @namespace    https://x.com/
// @version      0.0.2
// @description  Loads twitter-to-discord.user.js from a local HTTP server for live editing.
// @match        https://twitter.com/*
// @match        https://x.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      discord.com
// @require      http://127.0.0.1:8765/twitter-to-discord.user.js
// @run-at       document-end
// ==/UserScript==

// The @require line above tells Tampermonkey to fetch and run the dev file.
// For live-reload on every F5, set in Tampermonkey:
//   Settings → Config mode: Advanced → Externals → Update Interval: Always
// Without that, the @require is cached and you'd need to bump this loader's version.
