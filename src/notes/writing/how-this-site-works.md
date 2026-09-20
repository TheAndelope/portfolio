# how this site works

This whole thing is a single-page React app pretending to be Windows XP. No
database, no CMS — every window you can open is either a React component or a
file sitting in the repo.

## the windows are real components, the files are real files

The notes folder you are looking at right now is not a data structure I typed
out. It is `src/notes/` in the repository, read at build time with Vite's
`import.meta.glob`. Adding a post means adding a file; there is no list to
update and nothing to register.

The extension decides which application opens it, the same way it would on a
real desktop:

- `.txt` opens in **Notepad** and is shown exactly as written, monospace and
  unformatted
- `.md` shows up as a `.doc` and opens in **WordPad**, which renders headings,
  lists and images

That mapping is the reason the Explorer can show you a filename and have it
actually mean something.

## dates come from git

There is no "published" field anywhere. The created and modified dates in the
Details view are derived from the repository's own history — first commit that
touched the file, and the most recent one.

The awkward part is that the host shallow-clones the repo when it builds, so
`git log` there returns a truncated history that looks perfectly plausible and
is wrong. The fix is to merge three sources and take the earliest creation date
and the latest modification date, rather than trusting any single one:

```
created = min(cache, git, file mtime)
updated = max(cache, git)
```

Both operators are order-independent, so there is no precedence rule to get
wrong, and the answer can only ever improve as sources are added.

## images

Images live next to the post and are referenced with ordinary markdown, so the
file is still perfectly readable as plain text:

![a placeholder drawn as an SVG, sitting in src/notes/photos/](../photos/hello-world.svg)

## links

Every post has its own URL, so this page can be linked directly. Because
crawlers do not run JavaScript, the build also writes a small static HTML file
per post carrying its own title and description — otherwise every shared link
would unfurl as the same generic card.

---

Source is on [GitHub](https://github.com/theandelope).
