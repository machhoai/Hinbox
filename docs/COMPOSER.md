# Message composer

Draft changes save automatically. Enter sends the pending composer contents;
Ctrl+Enter inserts a newline at the caret. Enter does not send during IME
composition. The input grows with its content up to 240 px, then scrolls.

Emoji, GIF, received stickers, images, files and recording use icon controls.
The image picker requests a native image filter; the file picker accepts all
supported files. Picked media and completed recordings stay in the composer
with a removable preview, file type, name and size. Recordings can be played
before sending. GIF selection adds the original GIF to the same pending list.

The composer Send button handles files, a selected sticker and any typed text.
Files are queued first; text is queued as a separate message. On platforms
supporting albums, multiple still images are queued as an album. GIFs remain
individual animated attachments. No picker or preview sends immediately.

The existing size/count limits still apply without a permanent limits caption.
Sending waits for picking, inspection or recording to finish. Successfully
queued files are removed immediately; a failure leaves remaining files for
retry. File IDs and album request IDs are reused to avoid duplicate queueing.
Text typed during an in-flight send remains in the input and is saved again
after acceptance so the backend's draft clearing cannot erase the next draft.
