# ManhuaScrap Sources

This repository contains a custom Sozo Read source for **ManhuaPlus**.

It follows the same manifest/source layout used by [Spyou/sozoread-providers](https://github.com/Spyou/sozoread-providers).

## Contents

- `index.json` — source manifest describing the repository and included sources
- `manhuaplus.js` — scraper/provider implementation for ManhuaPlus

## Source included

| id | name | version | type | lang |
|---|---|---|---|---|
| `manhuaplus` | ManhuaPlus | `1.0.1` | manga | en |

## Install in Sozo Read

1. Open Sozo Read.
2. Go to **Settings → Sources → Repos**.
3. Tap **+**.
4. Paste the raw manifest URL for this repo.

   ```
   https://raw.githubusercontent.com/Nomaan788/ManhuaScrap/main/index.json
   ```

5. Install the `ManhuaPlus` source from the list.

> Do not paste the `.js` file URL directly. The app requires the repo manifest URL ending in `index.json`.

## Manifest URL example

Use this exact format after you publish the repo on GitHub:

```text
https://raw.githubusercontent.com/<your-github-username>/ManhuaScrap/main/index.json
```

Replace `<your-github-username>` with your GitHub account name. This is a manual placeholder; it does not automatically match anything in this repo.


## Source contract

This provider exports the standard Sozo Read functions:

- `getInfo()`
- `search(query, page, opts)`
- `getDetail(url)`
- `getChapters(seriesUrl)`
- `getPages(chapterUrl)`

The app expects these return objects:

- `search()` returns an array of `{ id, sourceId, title, url, cover, type }`
- `getDetail()` returns `{ id, sourceId, title, cover, url, author, status, description, genres, type, chapters }`
- `getPages()` returns an array of `{ url, headers }`

## Notes

- `manhuaplus.js` is written to match the Sozo provider contract.
- `index.json` includes the manifest entry for the source.
- The source version is `1.0.1`.

## Customizing

To add another source:

1. Copy the provider template or an existing source file.
2. Update `SOURCE_ID`, `SITE`, and the scrape logic.
3. Add a new entry to `index.json`.
4. Bump the `version` field in both `getInfo()` and the manifest entry.

## License

This repository is intended for personal or custom Sozo Read usage and follows the style of the original Sozo providers.
