---
name: footage-renamer
description: Renames a folder of video clips, and photos if asked, so that each file name says what is in the shot and what it is good for in an edit (Subject_Place_Action_Use_001). The agent looks at three frames of every clip, names each one, shows the whole list for checking, renames only after an OK, keeps the approved words for next time, and can undo. Use when someone wants to rename, tag, sort or organize their footage, clips or photos.
---

# Footage renamer

From the Social Media AI Workflow Library, Workflow 4 (https://smaiworkflowlibrary.com). The method comes from a video by 斯呆拉sister (stellasister) on rednote, "上百条视频素材🎬如何交给 AI快速整理？" ("How to let AI sort hundreds of video clips fast"), and is used with her permission. These instructions and the script are our own.

These instructions are for you, the AI agent. The person reads only what you tell them and may be new to this, so keep your messages short and plain.

## What the person gets

Camera file names such as C8042.MP4 say nothing about the shot. After this, every file name has four parts and a number:

`Subject_Place_Action_Use_001.MP4`, for example `Person_Cherry-blossom-street_Walking_Mood_007.MP4`

- Subject: the main thing in the shot.
- Place: where it was filmed.
- Action: what happens, in one to three words.
- Use: what the clip can do in an edit, such as open a scene or set a mood. It says what the clip is for, not only what is in it, which is what an editor looks for.
- The number keeps the names apart and follows the order of the list.

A clip often belongs to more than one kind, so sorting clips into one folder per kind works badly. A name like this can be found by any of its words, with a file search on the computer or in cloud storage.

The words of the names the person approves are kept in a word library, word-library.md. Later names reuse those words where they fit, so the same thing gets the same word in every project and one search finds all of it.

## Rules

- Change nothing in the footage folder until the person has seen the whole list and said OK. Then rename only with the script, which logs every change so it can be undone.
- Name each file from its picture. Do not guess from file names, dates or folder names.
- You need to see images. If you cannot open image files, stop and tell the person that this workflow needs a model that can see pictures (in DeepSeek Harness, choose DeepSeek-V4.1-Flash).
- If you cannot read or change the files in the footage folder, tell the person to open you in the folder that holds it, and stop.
- Write the names, uses and descriptions in the language the person wrote the request in.

## 1. Get ready

The script is scripts/footage.mjs, next to this file. Run every command from the folder you were opened in, like this: `node "<path to footage.mjs>" <command> "<footage folder>"`. Start with `node "<path to footage.mjs>" check`.

- It needs Node.js 20 or later. If Node.js is missing or older, tell the person and help them install the LTS version from https://nodejs.org.
- It needs ffmpeg, a free program that reads video files. If check says ffmpeg is not found, ask the person whether you may install it, then run the npm command that check prints. It downloads ffmpeg (20 to 30 MB) into the footage-renamer folder and needs no password. Run check again.

## 2. Count the footage

Run `scan` on the folder in "Which folder". Add `--photos` if "Photos too" says yes, and `--subfolders` if "Anything else" asks for clips in subfolders too.

scan makes a work folder here named "renaming <folder name>" and prints what it found. Tell the person, in one short message:

- how many clips (and photos) there are, and their total length;
- what happens next: you will look at three frames of each clip, give each one a name, and show them the whole list before anything changes;
- that if an editing project (Premiere Pro, CapCut, DaVinci Resolve and so on) already uses these clips, renaming them will make the project lose track of them, so they should tell you if that is the case.

Then go on.

## 3. Make the pictures

Run `pictures` on the folder. It makes one small picture per file in the work folder's pictures folder: for a clip, a frame from the start, middle and end, side by side; for a photo, a small copy. For hundreds of clips it can take a few minutes. It skips pictures that are already there, so you can run it again if it stops.

## 4. Name the files, 30 at a time

First run `words` on the folder. It prints the word library, if there is one yet, and the words used so far in this list. Run it again whenever you want to check which words you have used. The word library is word-library.md in the folder you were opened in; if the person said it is somewhere else, add `--library "<path>"` to every words, add and rename command.

Then repeat until every file has a name:

1. Run `pictures` with `--from <row> --to <row>` for the next 30 rows. It prints the paths of their pictures; each picture's name starts with its row number. Look at each one.
2. Write one row per file into batch.md in the work folder, replacing what is there:

   ```
   | 7 | Person_Cherry-blossom-street_Walking_Mood | Mood | A woman walks under cherry trees, smiling |
   ```

   The columns are: the row number; the new name's four parts joined by underscores, without a number or file ending (the script adds both); the use; one short sentence on what the file shows.
   - Use one word for one thing. When the word you want means the same as a word in the word library or earlier in this list (Lawn and Grass, 草地 and 草坪), use the word that is already there. Use a new word only when none of them fits: the library guides the words, it does not limit them.
   - For the Use, think of what an editor would reach for. Common uses: Opening-shot (a wide shot that shows where we are), Detail (a close-up of something small), Mood (sets a feeling), Story (moves the story along), Transition (gets from one scene to the next), B-roll (footage to show while someone talks), Talking (someone speaks to the camera), Product (shows a product). Keep the uses in one folder to about 8 to 14, so that each one finds a useful group of clips.
   - Join the words inside one part with hyphens: Cherry-blossom-street.
   - Give takes of the same shot the same four parts; the numbers keep them apart.
   - If a picture is dark, blurred or unclear, name what you can see and say so in the sentence. Do not invent what is not there.
3. Run `add`. It moves the rows into rename-list.md in the work folder and adds the numbers and file endings. It lists the batch's new words (words in neither the library nor other rows), with any existing word that looks like one of them, and any problem. If a new word means the same as an existing word, or a row has a problem, write the corrected row into batch.md and run add again.

If you lose your place, run `status`. It prints the first row without a name.

## 5. Let them check the list

When every file has a name, send the person one message that:

- tells them the list is in rename-list.md (give the full path), shows its first 10 rows, and asks them to read it and tell you what to change, or change it in the file themselves;
- asks two questions, leaving out any that "Anything else" already answered:
  1. Should the numbers follow the order the clips were filmed, or stay in the order of the current file names?
  2. After renaming, should each kind of shot go into its own folder, one per use (such as Mood or Detail), or should all the files stay together in this folder?

Make their changes through batch.md and add. If they changed the file themselves, run `add` once to check their changes. If they want the filming order, run `order` on the folder with `filmed` after it: the words of the names stay the same, and the numbers follow the order the files were filmed. Tell them what changed, and wait for their OK to rename.

## 6. Rename

1. Run `rename` with `--dry-run`. If it lists problems, fix them and tell the person what you changed.
2. Run `rename`, with `--folders` if they want one folder per use. It renames each file together with any file that shares its name (such as a camera's .XML, .SRT, .LRF or .THM file), so they stay together, and logs every change in the work folder. It then adds the words of the new names to the word library, word-library.md in the folder you were opened in.
3. Tell them how many files were renamed, where the log is, and that you can put the old names back if they ask. Tell them the words of these names are now in their word library (give its full path), so next time the same things get the same words; they can remove a word from word-library.md if they don't want it used again. To keep using it, they should open you in this same folder next time, or tell you where word-library.md is.
4. Delete the pictures folder in the work folder. Keep rename-list.md, which with its descriptions works as a catalogue of the footage, and the log.

## Undo

If the person asks for the old names back, run `undo`. It reverses the latest rename from its log. Files that were renamed or moved since then are skipped and listed. The words that renaming saved stay in the word library; tell the person, and remove any they don't want from word-library.md.

## Next time

The person sends the same request with another folder, from the same place. Run `words` before naming, and reuse the words in the word library where they fit.
