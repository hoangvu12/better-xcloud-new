# Live checks with the dev loader

The dev loader is a Tampermonkey userscript that `@require`s the build served by a local dev server, so each fresh build reaches the browser without reinstalling anything.

## Run the dev server

```sh
bun run dev                                   # builds and serves the main checkout
bun run dev --checkout D:/src/better-xcloud-t2   # builds and serves another checkout, e.g. an agent worktree
```

It builds into the system temp folder (`dist/` stays untouched), rebuilds whenever the checkout's `src/` changes, and serves:

- `http://127.0.0.1:4949/better-xcloud.user.js`: the latest successful build. A failed build keeps serving the previous one and prints the error.
- `http://127.0.0.1:4949/dev-loader.user.js`: the loader, for installing it.

The served checkout's `build.ts` must accept `--outdir`; checkouts from before the dev loader existed fail to build.

## One-time install (Brave or Chrome + Tampermonkey 5.x)

1. Open `brave://extensions`, then Tampermonkey's **Details**, and turn on **Allow User Scripts**. Manifest V3 Tampermonkey runs no scripts without it.
2. In the Tampermonkey dashboard, open **Settings**, set **Config mode** to **Advanced**, then under **Externals** set **Update Interval** to **Always**. Without this, Tampermonkey keeps serving its cached copy of the build.
3. Start `bun run dev`, open `http://127.0.0.1:4949/dev-loader.user.js` and click **Install**.
4. Disable any other Better xCloud script, and the opt-out script, on `play.xbox.com` and `www.xbox.com`. The loader runs on both: the old site at `www.xbox.com/<locale>/play` still uses its own integration path.

After the loader changes (its `@version` goes up), reinstall it from step 3.

## Each check

1. Make sure `bun run dev` is serving the checkout you want to test and has printed `Built …`.
2. Reload the page (`https://play.xbox.com/` or `https://www.xbox.com/<locale>/play`) **twice**. Tampermonkey fetches the new build during the first load and runs it on the next one.
3. In DevTools, filter the console by `[BxC]`.
