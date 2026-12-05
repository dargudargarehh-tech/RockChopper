# Rock Chopper — Patch Notes

## Latest Update (December 2026)

### Audio & Sound Effects (`sfx.js`)
* Added retro 8-bit Web Audio sound effects for swinging, mining rocks, shattering gems, chiseling with the Rusty Nail, earning Gold, leveling up, and boss alerts.
* Added an **SFX: ON / OFF** toggle button in the top HUD bar.

### Multiplayer World Sidebar
* Moved the Multiplayer World lobby and active world roster directly into the persistent right sidebar for quick access while mining.
* Updated Firebase Realtime Database rules to support `/multiplayerRooms` world creation and public room browsing.

### Title Screen & UI Polish
* Added a direct **Patch Notes** link on the Title Screen.
* Fixed a keyboard event `TypeError` in `gem-workshop.js` when pressing non-character keys.
