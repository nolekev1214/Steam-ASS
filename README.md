# Steam-ASS

Steam achievement secret santa web app. For each person in `src/members.csv`, it fetches Steam profile data and shows whether they unlocked a chosen achievement.

## Run locally

```bash
npm install
npm start
```

The server listens on `PORT` (default `8080`).

## Configuration

Edit `src/members.csv` to set each member's Steam ID, game ID, and target achievement. The first row is the header `steamID,username,gameID,achievementName`; every row must have all four fields. Wrap a field in double quotes if it contains a comma or a double quote, and double any double quotes inside it. The server loads and validates this file at startup.

## Deploy

Deploy to Google App Engine with:

```bash
gcloud app deploy
```

## Preview

![Site screenshot](images/site-preview.png)
[Live site: https://steam-ass.com](https://steam-ass.com)
