# Footage Renamer

Rename a folder of video clips with an AI agent, so that every file name says what is in the shot and what it is good for in an edit: `Person_Cherry-blossom-street_Walking_Mood_007.MP4` instead of `C8048.MP4`. Part of the Social Media AI Workflow Library (DSM 596 capstone, USC), Workflow 4.

- **The agent looks at every clip**: a script takes a frame from the start, middle and end of each clip, and the agent describes the clip from those frames.
- **You check the words first**: you don't need a word list of your own. After looking at every clip, the agent drafts one from your footage (subjects, places, actions and uses) for you to change or approve, and names the files with it.
- **The same words every time**: the words of the names you approve are saved in a word library, `word-library.md`. Next time the agent starts the word list from it and reuses a saved word whenever it means the same thing (Grass again rather than Lawn), so a file search finds every clip of it, across projects. New words are still allowed; the library guides the names, it does not limit them.
- **Nothing changes until you say OK**: after the word list, you choose whether the numbers follow the filming order and whether the files go into folders named after one part of their names (subject, place, action or use). Then you see the whole list of new names, with a sentence on what each clip shows.
- **Files stay together**: files that a camera saves next to a clip under the same name (an .XML, .SRT, .LRF or .THM file, or a RAW photo next to its JPG) are renamed with it. Other files with the same name, such as a music track, keep their names.
- **Copies, if you prefer**: the agent can leave your files as they are and put renamed copies in a new folder or one you choose, with the clips from every subfolder together. No name is taken twice: in a folder that already has renamed files, the numbers start after the highest one.
- **Undo**: every change is logged, and one command puts the old names back, or removes the copies.
- **Your footage stays on your computer.** The agent looks only at the small pictures the script makes; your agent app sends those to its model.

## How to start

Open your agent (Claude Code, Codex or DeepSeek Harness, with a model that can see images) in the folder that holds your footage folder, and send:

```
Use the footage renamer at https://github.com/upiznhec/footage-renamer. If it isn't in this folder yet, download it here first. Then follow skills/footage-renamer/SKILL.md.

Rename my clips.
Which folder: [paste the path of the folder that holds your clips]
Photos too: [yes / no]
Renamed copies: [a folder's path / new folder / no. Copies leave your files unchanged but can take as much disk space as your clips; with no, your files themselves are renamed]
Anything else: [e.g., also rename the clips in its subfolders, or leave this blank]
```

To copy a folder's path on a Mac, right-click the folder in Finder, hold the Option key, and choose Copy "Busan trip" as Pathname. On Windows, right-click it in File Explorer and choose Copy as path (on Windows 10, hold Shift while you right-click). Quotation marks around the path are fine.

With renamed copies, your files keep their names and places, so an editing project that uses them keeps working, and the clips from every subfolder end up together in one folder. Give a folder's path to put the copies in that folder, such as a footage library you keep: if it already has renamed files, the new numbers start after its highest one, so no name is taken twice. Or write new folder to put them in a new folder next to your footage folder, such as "Busan trip (renamed)". The agent tells you how much disk space the copies need before copying, and stops if the drive doesn't have enough. On a Mac's own drive (APFS), copies on that same drive share their data with your files and take almost no extra space; on another drive, a memory card or most external drives, they take as much space as the clips.

Your word library, `word-library.md`, is saved in the folder you opened the agent in. Next time, open the agent in the same folder (keeping each shoot in its own folder inside it), so new names use the same words.

On a Mac, after renaming, you can also have each clip's description added to its tags, so a search in Finder or Spotlight finds a clip by any word of its description. Send:

```
Use the footage renamer in this folder to add the description of each clip in [your footage folder] to its tags.
```

To take these tags off again: `Use the footage renamer in this folder to remove the description tags from the clips in [your footage folder].` Undoing the renaming takes them off too.

The agent follows [skills/footage-renamer/SKILL.md](skills/footage-renamer/SKILL.md) and runs [scripts/footage.mjs](skills/footage-renamer/scripts/footage.mjs) for counting, pictures, checking the list, renaming, undo and tags (tags use [scripts/finder-tags.js](skills/footage-renamer/scripts/finder-tags.js), macOS only).

Needs Node.js 20 or newer and ffmpeg. If ffmpeg is missing, the agent asks before installing it. Tests: `npm test` (needs ffmpeg).

## Credits

The method (look at frames of each clip, build a word library, name each clip Subject_Place_Action_Use_number, check the list, then rename) comes from a video by 斯呆拉sister (stellasister) on rednote, [上百条视频素材🎬如何交给 AI快速整理？](https://www.xiaohongshu.com/explore/6a93f71f000000002a03e0d3), and is used with her permission. The instructions and the script in this repository are our own and are under the [MIT License](LICENSE).
