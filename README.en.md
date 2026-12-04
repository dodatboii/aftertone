# Aftertone · 余听

[中文指南](README.md)

A local-first music journal for rating albums and keeping track-by-track listening notes. Sharing the source does not share your collection. Each listener runs their own copy.

## Run locally

Download **Code → Download ZIP** and extract it into a writable folder, or clone the repository. Install Python 3.8+ and make sure the `curl` command is available for online imports. No Python packages, Node installation, or sign-in required.

From the repository root:

| Platform | Command |
| --- | --- |
| macOS / Linux | `python3 "余听/server.py" --open` |
| Windows | `py -3 "余听/server.py" --open` (or use `python` instead of `py -3`) |

On macOS you can also double-click `余听/启动余听.command`. Visit [your local shelf](http://127.0.0.1:8736/) and keep the terminal open. Press Ctrl+C to stop. If the port is busy, append `--port 8737`. The server is loopback-only; do not expose it publicly or deploy it to GitHub Pages.

## Write a review

Choose **English** from the header. Your browser remembers the language; album titles and your own writing stay untouched. Search NetEase Music by album or artist, or paste a full album link. Choose the correct edition to import its cover and tracks. Manual entry also works offline.

Give the album a rating from 0 to 10, with up to one decimal place. Add an album review and optional track scores and notes. Save to the shelf: the five bands are [0,2), [2,4), [4,6), [6,8), and [8,10]. Select a saved album to revise it.

## Your data

Stop the server and copy `余听/data/` to back up your SQLite library and cached covers. The unfinished draft lives only in the original browser. Share the source archive from Git, not a zip of your used installation. NetEase metadata availability may vary by region and over time. Aftertone does not collect NetEase credentials or download music.
