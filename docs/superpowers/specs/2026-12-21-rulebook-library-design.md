# Rulebook library

## Intent

Reading and searching a rulebook needs a seat in a campaign today. An imported book should be usable on its own, so that the parser and the search serve people who run no campaign. The order becomes rulebook first, campaign second.

The data already works this way: a book is imported once and each campaign picks one. What changes is access and the way into the app.

## Goals

- Anyone who opens the server can choose a rulebook, search it, read rule pages and follow linked terms. No sign-in, code or campaign.
- A campaign can be started from a book's page.

## Non-goals

- Importing or editing without the admin. Importing stays an admin job.
- The book's PDF. It stays for campaign members.
- Accounts, notes or bookmarks in the library.

## Behaviour

```
Start screen
  Rulebooks                     first
    [Book] -> search, rule pages, linked terms, page numbers
              "Start a campaign with this book"
  Your campaigns
  Join a campaign
```

- GM chapters and setting chapters are hidden until the reader accepts a warning. The choice lasts until the app is closed.
- The library shows the book as imported, at its latest version. Rule changes, additions and variants of a campaign stay in that campaign and never show in the library.
- The library is read-only.
- Inside a campaign nothing changes.

## Access and exposure

The library is open to everyone who can reach the server, by the owner's decision. On a server reachable from the internet, the text of the imported books is public and may be indexed by search engines. The setup guide says so plainly. The API gives only text and page numbers, never an uploaded file, and limits request rates.

## Approaches

| Approach | Trade-off |
| --- | --- |
| Read-only library in the existing app, reusing rule search and rule pages (chosen) | One set of screens. The API needs a second, campaign-free way in that must not leak campaign data. |
| A separate library app | Independent, but duplicates search and reading. |

Rejected for access: a library password (the recommendation), and user accounts.
