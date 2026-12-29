# rolodex

A year wheel (like a slot machine) on the left and a Notes-style page for the selected year on the
right. Switch to the timeline view for a ruler of the years that have notes. Built with React + Vite;
notes live in Supabase, and the site is hosted on GitHub Pages.

A first visit opens on a landing page (`#/new`): the site's Mondrian icon, filling the window, where each block
leads to a page and hovering over one reveals what's behind it. Someone new who follows a link to a certain page sees the painting
first too, with only that page's block to click.

## Run it

```
npm install
cp .env.example .env   # add your Supabase URL + publishable key (or leave empty for local-only mode)
npm run dev
```

The æ icon (bottom right) opens the morpheme page, for new vocabulary: each one is
looked up (Wiktionary data, no key needed) and saved with its definitions. It needs the `morphemes` table from
`supabase/setup.sql`.

To save words as you read on an iPhone, make a shortcut in the Shortcuts app that sends the selected or
copied word to `add_morpheme` (in `supabase/setup.sql`) and then shows its definition. The page fills in the
definition the next time it's open.

The morpheme page also works with no internet, once a device has opened it online: the site and your
list are kept on the device, and changes wait there until they can be uploaded.

The quotation-mark icon opens the notes page: a running list of phrases and other notes, oldest first, each with the day it
was added. It needs the `phrases` table from `supabase/setup.sql`.
It is private: the database gives the notes out only for the password, which the browser then remembers. The
weekly backup leaves them out, because this repo is public.

To save a note from an iPhone, make a shortcut that sends the clipboard to `add_phrase` (in `supabase/setup.sql`)
as `p_body`, with your password as `p_password`.

New rolodex entries and notes can also be added with no internet: they wait on the device, shown in grey, and
upload by themselves the next time the site is open with a connection. Changing saved ones needs internet.

## Backend (Supabase)

1. Create a project, then run `supabase/setup.sql` in the SQL Editor (set your password in the
   `app_secret` row first; never commit it).
2. Deploy `supabase/functions/add-entry` with "Verify JWT" off (needed for notes with photos).
3. Put the project URL and publishable key in `.env`.

## Host it (GitHub Pages)

1. Repo → Settings → Secrets and variables → Actions: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. Settings → Pages → Source: **GitHub Actions**.
3. Push to `main`; `.github/workflows/deploy.yml` builds and publishes the site.

A weekly workflow (`.github/workflows/backup.yml`) saves all notes into `backup/` and keeps the free
Supabase project from pausing.
