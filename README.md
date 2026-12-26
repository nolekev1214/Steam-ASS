# Steam-ASS

Steam achievement secret santa web app. For each person in `members.json`, it fetches Steam profile data and shows whether they unlocked a chosen achievement.

## Run locally

```bash
npm install
npm start
```

The server listens on `PORT` (default `8080`).

## Configuration

Edit `members.json` to set each member's Steam ID, game ID, and target achievement.

## Deploy

Deploy to Google App Engine with:

```bash
gcloud app deploy
```

![Site screenshot](images/site-preview.png)

[Live site: https://steam-ass.com](https://steam-ass.com)
