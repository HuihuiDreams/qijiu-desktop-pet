DeskPet: YueQi & ShenJiu Desktop Pet

This is a desktop pet app themed around The Scum Villain's Self-Saving System.
Yue Qingyuan (Yue Qi) and Shen Qingqiu (Shen Jiu) can walk, rest, cultivate, and occasionally interact on your desktop.

========================================
📦 Download & Installation
========================================

This app supports both Windows and macOS:
- Windows:
  - System Requirements: Windows 10 / 11 (64-bit). Legacy versions like Windows 7 / 8 / 8.1 and all 32-bit operating systems are not supported due to modern Electron architecture.
  - Installation: Download the `.exe` installer and run it.
- macOS:
  - System Requirements: macOS 13.0 (Ventura) or higher.
  - Architecture:
    - Apple Silicon (M1/M2/M3, etc.): Download `*-arm64.dmg`.
    - Intel: Download `*-x64.dmg`.
  - Installation: Double-click the `.dmg` file, drag the "七九爱宠" (DeskPet) icon to your Applications folder.
  - Manual update:
    - Quit the current app from the tray menu first.
    - Open the new `.dmg`, drag "七九爱宠" into Applications, and choose to replace the old version.
    - If macOS blocks the updated app on first launch, allow it again in Privacy & Security or rerun `xattr -cr /Applications/七九爱宠.app`.
  - Bypass "Unidentified Developer / Damaged" Warning (Note: As an independent developer distributing this program on a small scale, I cannot afford Apple's annual $99 developer certificate fee, so users need to manually bypass security settings. Please rest assured that this program is open-source and contains absolutely no malicious code):
    - Method 1: Go to "System Settings -> Privacy & Security", scroll down to find the blocked "七九爱宠", click "Open Anyway", and enter your password.
    - Method 2: Open Terminal and run: `xattr -cr /Applications/七九爱宠.app`

========================================
🚀 Basic Controls
========================================

After launch, both characters will appear on your desktop.

- Drag a character: hold the left mouse button and drag them to your preferred position.
- Open a character menu: right-click a character (or press and hold on a character for ~0.5s with a stylus) to use actions such as "🍎 Feed", "💤 Rest", "🧘🏻‍♂️ Cultivate", "🤚 QiGe Spoils", "🤚 XiaoJiu Clings", or "📊 Status" (opens the status panel).
- Open the tray menu: on Windows, right-click the green "79" icon in the lower-right taskbar tray; on macOS, click the "79" icon on the right side of the top menu bar (shown in black and white to match the menu bar) for more settings.

The tray menu lets you:
- "📊 Show Status Panel" / "📊 Hide Status Panel": open or close the status panel.
- "🧘🏻‍♂️ Cang Qiong Seclusion" / "🧘🏻‍♂️ In Seclusion N min" / "🧘🏻‍♂️ Seclusion Complete": open the Pomodoro countdown window; the tray label reflects the current seclusion state.
- "🎨 Choose Skin…": opens the visual skin selector gallery window where you can browse and switch built-in skins (Default Skin, Cute Birds, Cat & Bunny, and School AU). Each card cleanly separates the skin preview image, name, and artist credit onto different lines. Click a card to preview without saving, then click "Confirm" to save. Click "Cancel", press ESC, or close the window to restore the original skin. Switching to another window keeps the preview.
- "⏸️ Pause Walking" or "🚶🏻‍♂️ Resume Walking": unavailable while a seclusion session has hidden the pets (the same applies to Hide/Show Pets).
- "👻 Hide Pets" or "👻 Show Pets": temporarily hide all pets (the screensaver and break reminders will also be disabled while hidden).
- "🔄 Reset Position"
- "🖥️ Switch Screen": move pets between displays (macOS multi-display only)
- "⚙️ Settings…": open the unified Settings window with three tabs ("Appearance", "Companion", and "System") to adjust pet size, jump to the skin selector, toggle Realm Awareness, Weather Sync & city, Break Reminder & interval, Sweet Screensaver & wait time, interface language, and Launch at Login.
- "📦 Check for Updates": packaged Windows builds show download progress and support automatic upgrade; macOS guides you to download and replace the DMG manually.
- "🛠️ Developer Tools": shown only in development mode.
- "❌ Quit"
- "🏷️ Version": shows the current app version at the bottom of the tray menu.

If you use multiple monitors, you can drag characters or the status panel to a secondary display.
To switch languages, open "⚙️ Settings… -> System" from the tray menu and select "中文", "English", or "日本語"; the main window, right-click menus, status panel, Pomodoro, skin/settings windows, and update prompts refresh together.

========================================
🧘🏻‍♂️ Cang Qiong Seclusion
========================================

Cang Qiong Seclusion is the lightweight Pomodoro feature.
Open it from the tray menu with "🧘🏻‍♂️ Cang Qiong Seclusion"; while running, the tray menu shows "🧘🏻‍♂️ In Seclusion N min", and after completion it shows "🧘🏻‍♂️ Seclusion Complete".

Enter the focus duration in minutes. The input defaults to the last duration you used; the first run or invalid input falls back to 25 minutes.
After you start, Yue Qi and Shen Jiu leave the desktop and appear together in a cultivation illustration, alongside the timer and progress bar. A faint gold “七九” calligraphy emblem gently pulses at the center of the dial.
The Pomodoro window is pinned on top by default. Use "Unpin" or "Pin on top" in the window header to toggle it.
When the countdown ends, a resonant singing-bowl chime plays as a gold “七九” seal lands with expanding ripples. The seal then fades into an ink watermark behind a kissing illustration and an encouragement message. The dial and completion animations are simplified when your system's reduced-motion setting is enabled.
Click "Exit Seclusion", stop early, or close the window to return the pets to their previous visibility and walking state.

========================================
🎨 Skins & Display
========================================

The app currently includes four built-in skins:
- Default Skin - (Artist) Hamster Salad
- Cute Birds - (Artist) Hamster Salad
- Cat & Bunny - (Artist) Violetfirefly
- School AU - (Artist) M_Shang

Visual Skin Gallery:
Clicking "🎨 Choose Skin…" in the tray menu opens a dedicated visual skin gallery window. Each skin card displays the exclusive preview image (kiss sprite), skin name, and artist signature ("🎨 Artist") across separate lines.
- Live Preview: Clicking any card instantly updates the desktop characters so you can preview the skin in real time.
- Confirm & Cancel: Previews do not change your saved skin. When you are satisfied, click "Confirm" to save. Clicking "Cancel", pressing ESC, or closing the window restores your original skin. Switching to another window or minimizing keeps the preview; open the gallery again from the tray to continue choosing.

Skin Actions & Fallback:
Skins replace standing, walking, hungry, sleeping, feeding, cultivating, care, kiss, hug, and share-food visuals together.
Missing optional action assets use default assets where possible. If a required standing image or walking frame fails to load during a switch, the app restores the last successfully loaded skin. "Confirm" then shows an error and refuses to save; you can choose another skin or cancel.

When pets move between displays with different scale factors, the character sprites, right-click menu, and Qi effects scale with the current display to keep their visual size consistent.

Stylus & iPad Sidecar Compatibility:
- Supported:
  - Mac trackpad or a mouse connected directly to your Mac (move the cursor onto the iPad display to click, drag, and right-click, or use "🖥️ Switch Screen" in the tray menu to move pets back to the Mac).
  - Official Apple Pencil on iPad models with Apple Pencil Hover (e.g. M2/M4 iPad Pro, M2/M3 iPad Air): hovering near the screen wakes pet interaction and supports tapping, dragging, and pressing for 0.5s to open the menu.
  - Windows touchscreens and standard styluses (e.g. Surface Pen, Wacom; not individually verified on every model—if the first tap passes through, try tapping once more in place).
- Not Supported (macOS Sidecar system limitations):
  - Passive uncharged capacitive styluses (rubber-tip / disc-tip pens emulating finger touch) and single-finger touch.
  - Apple Pencils or third-party active styluses without Hover that do not move the macOS system cursor on tap (while the transparent overlay is click-through, macOS does not notify DeskPet before delivering the tap to underlying apps).
  - Trackpads on keyboards attached directly to the iPad (they do not control the macOS cursor in Sidecar mode).

Pet Size:
Open "⚙️ Settings… -> Appearance" from the tray and drag the slider to live-preview both pets at 50%–150% size, in 5% steps (default: 100%). Interaction scenes, Qi auras, the local screensaver scene, and weather effects scale with them.
Changes save automatically on slider release, keyboard step, or window close; "Reset" restores 100% immediately. The Appearance tab also shows your current skin and a shortcut to open the Skin Selector.

Calligraphy Details:
Character menus and the status panel use calligraphic character names in Chinese and Japanese, and retain English names in English, with faint ink backgrounds. The status panel also has a gold seal. The skin selector and unified settings windows show the same gold ornament beside their localized titles. The unified settings window also features vertical "Yue Qingyuan (岳清源)" and "Shen Qingqiu (沈清秋)" calligraphic ink watermarks in its lower corners.

========================================
🪟 Realm Awareness
========================================

When Realm Awareness is enabled, the pets can sense the edge of the current active window, the Windows taskbar, or the macOS Dock.
During idle walking, they may stroll to the top edge of the active window, the area above the taskbar, or the area above the Dock, making them feel more connected to your desktop.

You can toggle the "Realm Awareness" switch under "⚙️ Settings… -> Appearance".
If the current system does not support it, the setting displays an unavailable notice and disables toggling.

========================================
🌤️ Weather Awareness & Time Sync
========================================

Pets will automatically transition into morning (from 05:00), daytime (from 11:00), dusk (from 17:00), evening (from 20:00), or late night (from 00:00) based on your local time.
During late night (00:00 - 04:59), they become quieter, more prone to sleeping, move less, and may refuse interactions. In this sleepy state, they may occasionally talk in their sleep, and if both pets are on screen with high affection, they might trigger a sweet linked dream dialogue.

If you want them to sense real-world weather, turn on "Weather Sync" and save your city name under "⚙️ Settings… -> Companion" (you can also enter and validate your city before enabling Weather Sync).
When it rains, snows, gets windy, thunders, or becomes hot (≥33°C), lightweight local particle or glow effects appear near the pets. Thunderstorms render rain with brief lightning flashes, windy weather adds slanted airflow wisps, and hot weather creates pulsing heatwave glows with rising shimmering heat particles at the characters' feet. Characters may also trigger weather-specific dialogue.
If weather sync is disabled or offline, time-based atmosphere changes still apply.

========================================
⏰ Break Reminder
========================================

When Break Reminder is enabled, the app reminds you to stand up and move around after a continuous active period.
When it triggers, Yue Qi and Shen Jiu move near the center of the screen and show break reminder dialogue. You can click a character to dismiss it, or wait about 20 seconds for it to disappear automatically.

You can toggle "Break Reminder" under "⚙️ Settings… -> Companion" and select 30, 45, 60, 90, or 120 minutes for the reminder interval.
Locking the screen, suspending the computer, or stepping away long enough resets the timer. If pets are hidden, the reminder will not pop up and the next interval starts fresh.

========================================
💕 CP Sweet Screensaver
========================================

After the system has been idle longer than the configured wait time, the screensaver starts:
- Yueqi and Shenjiu play a CP combo at the center of the screen: share food -> hug -> kiss.
- The combo loops until input is detected or it is silently canceled by a lock, fullscreen app, or similar interruption.
- When they detect that you are back, each pet shows a dialogue bubble above its head (each picks one of three lines at random, e.g. Yueqi: "So shy... 😳"; Shenjiu: "Busted! ❗️") and then runs back to its original spot.

In the tray under "⚙️ Settings… -> Companion", you can:
- Toggle the "Sweet Screensaver" switch.
- Choose 1 / 3 / 5 / 10 / 15 / 30 min for "Wait Time" (default: 3 min).

Note:
This app does NOT block or modify Windows screen-off / sleep timing.
To see the animation, make sure the Windows "turn off screen" and "sleep" timers are set later than the selected CP wait time.
Windows 11 defaults to about 5 minutes when plugged in; if you want a wait of 5 minutes or longer, lengthen the screen-off / sleep timers in the system power settings.

========================================
📹 Meeting Auto-Hide
========================================

Meeting Auto-Hide automatically hides the pets when meeting activity is detected, so they do not cover a meeting window, appear in screen sharing, or distract from a call.

- The current MVP is mainly calibrated against Windows Teams; Zoom, Webex, Slack, and Discord (on Windows and macOS) are detected with the same rule, but their thresholds have not been measured individually.
- After the meeting ends, pets usually reappear within about 15 seconds.
- If you manually hid the pets before the meeting, they will not be shown automatically afterward.
- If you manually show the pets while they were hidden by meeting detection, that clears the current auto-hide state.
- The detector only uses meeting app process names and UDP endpoint counts. It does not read meeting titles, window titles, browser URLs, audio/video content, or screen contents.

========================================
📦 Updates
========================================

- Windows packaged builds: use "📦 Check for Updates" from the tray menu to check GitHub Releases. When a new version is available, a progress window is shown during download, and you can restart to install after it finishes.
- macOS: because the app is not currently signed with an Apple Developer ID certificate, update checks show the current and latest version, then guide you to open Releases, download the new DMG, and replace the app manually.
- Development mode: update checks are not supported under `npm run dev`; use a packaged build to verify the update flow.

========================================
📊 Cultivation Status
========================================

The status panel shows four main stats: Affection, Satiety, Qi, and Mood.
These stats change slowly over time: natural consumption is calculated every 5 minutes.
Even if you close the app, some consumption will be calculated from offline time the next time you open it.

1. ❤️ Affection

Affection represents the bond between the two characters.
Natural consumption:
- Decreases by 1 every 2 hours.

Ways to increase it:
- Right-click Shen Jiu and choose "🤚 QiGe Spoils".
- Right-click Yue Qi and choose "🤚 XiaoJiu Clings".
- It may also increase when the two walk close enough to trigger an interaction.

Higher affection unlocks closer interactions:
- Average Affection of both pets reaches 20: they may cultivate together.
- Average Affection of both pets reaches 50: they may hug.
- Average Affection of both pets reaches 70: they may kiss.

2. 🍖 Satiety

Satiety shows whether a character is hungry.
When satiety is too low, the character becomes low-energy and Mood drops faster.

Natural consumption:
- Decreases by 2 every 5 minutes.

How to restore:
- Right-click a character and choose "🍎 Feed" to restore 25 Satiety.

Notes:
- Choosing "💤 Rest" consumes 10 Satiety and restores 15 Mood and 10 Qi.
- Below 30 Satiety, Mood drops faster.
- Below 25 Satiety, the character becomes hungry: it shows a hungry expression, occasionally complains in bubbles, and an orange warning glow appears around it.

Small hidden interaction:
When the two are close and trigger "Share Food", Yue Qi may give his food to Shen Jiu.
Yue Qi loses 5 Satiety, and Shen Jiu restores 10 Satiety.
Share Food only triggers when Yue Qi has at least 5 Satiety, so he will not keep feeding Shen Jiu after his Satiety has bottomed out.
If they spend a lot of time together, Yue Qi may get hungry faster.

Cultivation benefit:
When they trigger "Cultivate Together", Yue Qi also restores 15 Satiety. The existing Qi and Affection rewards for both characters are unchanged.

3. 🧘🏻‍♂️ Qi

Qi represents a character's energy.
When Qi is too low, Mood becomes easier to lose.

Natural consumption:
- Decreases by 2 every 5 minutes.

How to restore:
- Right-click a character and choose "🧘🏻‍♂️ Cultivate": they meditate for 30 seconds and restore 1 Qi per second.
- Right-click a character and choose "💤 Rest": restores 10 Qi and 15 Mood, and consumes 10 Satiety.
- When the two interact, they may cultivate together and restore Qi at 1.5x the single-character meditation amount.

Note:
- Below 20 Qi, Mood drops faster.

4. ✨ Mood

Mood represents a character's emotional and mental state.
Being too hungry or too tired affects Mood.

Natural consumption:
- Decreases by 2 every 5 minutes.

Extra consumption:
- Mood drops faster when Satiety is below 30 or Qi is below 20.

Ways to improve it:
- "🍎 Feed"
- "🤚 QiGe Spoils" or "🤚 XiaoJiu Clings"
- Let the two characters interact naturally.

========================================
🎨 Visual Hints
========================================

You can also judge their status visually without keeping the status panel open:

- Green glow: cultivating, Qi will recover.
- Orange glow: Satiety is below 25, feed them soon.
- Semi-transparent body: Mood is below 25, they need company, food, or care.

========================================
💡 Tips
========================================

1. Remember to use "🍎 Feed": being too hungry affects Rest and Mood.
2. Try dragging them closer: interactions are easier within 180 pixels.
3. Interactions have a 1-minute cooldown: they will not trigger again immediately.
4. Interaction poses separate automatically: even if you drag them onto the same spot, the app nudges them apart when an interaction starts so kiss, hug, greet, and other animations do not overlap badly.
5. No manual save is needed: the app automatically saves character stats and positions.
6. If you cannot find them, use "🔄 Reset Position" in the tray menu.
