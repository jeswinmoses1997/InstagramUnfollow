# Instagram Unfollow

A small app that runs on your own computer, finds the Instagram accounts that don't
follow you back, and unfollows them. Anyone with the code can use it on their own
account by uploading their own Instagram export.

> **Warning:** automation is against Instagram's Terms of Use. Your account can be
> blocked, restricted or banned. There is no daily limit. Use at your own risk, only
> on your own account. This project is not affiliated with Instagram.

> **Status:** tested against fake pages only. A full run on real Instagram has not
> been verified; watch your first run.

## What you need

- [Node.js](https://nodejs.org) 20.11 or newer
- [Google Chrome](https://www.google.com/chrome/)
- Developed on macOS (Apple Silicon); Windows and Linux are untested

## Install and run

    git clone https://github.com/jeswinmoses1997/InstagramUnfollow.git
    cd InstagramUnfollow
    npm install
    npm start

Open http://localhost:3000. A welcome screen explains each step.

## Steps

1. On Instagram: Accounts Center > Your information and permissions > Download your
   information. Choose **Followers and following**, **JSON**, **All time**.
2. Unzip the download. The files are in `connections/followers_and_following/`.
3. In the app, upload `following.json` and every `followers_*.json` together.
4. Tick the accounts you want to keep.
5. Click **Start unfollowing**. Log in to the Chrome window the first time, with
   Instagram in English. There is no further confirmation.

Keep the terminal and Chrome window open, the computer plugged in and the lid open.

## How it behaves

- It makes no API requests of its own; it loads profiles and clicks buttons.
- An account is unfollowed only if its profile data says it does not follow you.
  If that can't be confirmed it is skipped, and 5 in a row stop the run.
- It stops on a block warning, verification request or "too many requests".
- It waits 3-8 s between accounts (`GAP_SECONDS` in `lib/runner.js`).
- Use a fresh export; an old one misses recent changes.

## Privacy

Everything stays on your computer. The app never asks for your password: you log in
inside Chrome. The `data/` folder holds your list and logged-in session. Never share
it. To start over, or before someone else uses the same copy, stop the app and
delete `data/`.

## Test

    npm test

The tests use fake pages and never contact Instagram.

## License

[MIT](LICENSE)
