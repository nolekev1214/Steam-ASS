let convert = require("xml-js");
let axios = require("axios");
let http = require("http");
let fs = require("fs");
let path = require("path");
let nunjucks = require("nunjucks");
let { loadMembers } = require("./members.js");
let members = loadMembers(path.join(__dirname, "members.csv"));

const ROOT = path.resolve(__dirname);
const STATIC_PREFIXES = ["/css/", "/vendor/", "/fonts/", "/images/", "/static/"];
const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".html": "text/html; charset=utf-8",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};
const HTTP_TIMEOUT_MS = 10000;

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return CONTENT_TYPES[ext] || "application/octet-stream";
}

function decodeRequestPath(urlValue) {
  const rawPath = String(urlValue || "/").split("?")[0];
  try {
    return decodeURIComponent(rawPath);
  } catch (error) {
    return null;
  }
}

function resolveStaticPath(requestPath) {
  const isAllowed =
    requestPath === "/favicon.ico" ||
    STATIC_PREFIXES.some((prefix) => requestPath.startsWith(prefix));
  if (!isAllowed) return null;

  const resolved = path.resolve(ROOT, "." + requestPath);
  const rootPrefix = ROOT.endsWith(path.sep) ? ROOT : ROOT + path.sep;
  if (resolved !== ROOT && !resolved.startsWith(rootPrefix)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  return resolved;
}

function sendNotFound(res, urlValue) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(`Invalid Request to ${urlValue}`);
}

function serveStatic(res, urlValue, filePath) {
  fs.readFile(filePath, function (err, data) {
    if (err) {
      sendNotFound(res, urlValue);
      return;
    }
    res.writeHead(200, { "Content-Type": getContentType(filePath) });
    res.end(data);
  });
}

function getChildren(node) {
  return (node && Array.isArray(node.elements) && node.elements) || [];
}

function findChild(node, name) {
  return getChildren(node).find((el) => el && el.name === name);
}

function getText(node) {
  const first = getChildren(node)[0];
  if (!first) return "";
  if (typeof first.cdata === "string") return first.cdata;
  if (typeof first.text === "string") return first.text;
  return "";
}

async function fetchXml(url) {
  try {
    const response = await axios.get(url, {
      timeout: HTTP_TIMEOUT_MS,
      validateStatus: () => true,
      responseType: "text",
      transformResponse: [(data) => data],
    });
    if (response.status !== 200 || typeof response.data !== "string") {
      return null;
    }
    return response.data;
  } catch (error) {
    return null;
  }
}

function fetchSteamProfile(steamID) {
  return fetchXml(`https://steamcommunity.com/profiles/${steamID}/?xml=1`);
}

function fetchSteamStats(steamID, gameID) {
  return fetchXml(
    `https://steamcommunity.com/profiles/${steamID}/stats/${gameID}/?xml=1`
  );
}

function parseProfileAvatar(profileXml, username) {
  if (!profileXml) return "";
  try {
    const profile = convert.xml2js(profileXml);
    const profileRoot = findChild(profile, "profile") || getChildren(profile)[0];
    return getText(findChild(profileRoot, "avatarMedium"));
  } catch (error) {
    console.log(`Failed to find profile avatar for user ${username}`);
    console.error(error);
    return "";
  }
}

function parseAchievementStats(statsXml, input) {
  const out = {
    complete: 0,
    iconComplete: "",
    iconIncomplete: "",
    description: "",
    gameIcon: "",
    gameName: "",
  };
  if (!statsXml) {
    out.description = "Failed to access steam";
    return out;
  }
  out.complete = false;

  try {
    const steamProfile = convert.xml2js(statsXml);
    const statsRoot =
      findChild(steamProfile, "playerstats") || getChildren(steamProfile)[0];
    const achievementsNode = findChild(statsRoot, "achievements");
    const gameNode = findChild(statsRoot, "game");
    const achievements = getChildren(achievementsNode).filter(
      (el) => el && el.name === "achievement"
    );

    achievements.forEach((achievement) => {
      const achievementName = getText(findChild(achievement, "name"));
      if (achievementName === input.achievementName) {
        out.complete = Boolean(achievement.attributes && achievement.attributes.closed == 1);
        out.iconComplete = getText(findChild(achievement, "iconClosed"));
        out.iconIncomplete = getText(findChild(achievement, "iconOpen"));
        out.description = getText(findChild(achievement, "description"));
        out.gameIcon = getText(findChild(gameNode, "gameLogo"));
        out.gameName = getText(findChild(gameNode, "gameName"));
      }
    });
  } catch (error) {
    console.log(`Failed to find achievement for user ${input.username}`);
    console.error(error);
  }

  return out;
}

function hasIncompleteUserData(userData) {
  return !userData.avatar || !userData.gameIcon || !userData.gameName || !userData.description;
}

async function extractAchievementInfo(input) {
  const [profileXml, statsXml] = await Promise.all([
    fetchSteamProfile(input.steamID),
    fetchSteamStats(input.steamID, input.gameID),
  ]);

  if (!profileXml || !statsXml) {
    console.log(`Failed to collect data for user ${input.username}`);
    return null;
  }

  const out = {
    complete: 0,
    iconComplete: "",
    iconIncomplete: "",
    name: input.achievementName,
    description: "",
    gameIcon: "",
    gameName: "",
    username: input.username,
    avatar: parseProfileAvatar(profileXml, input.username),
    steamID: input.steamID,
    gameID: input.gameID,
  };

  const stats = parseAchievementStats(statsXml, input);
  Object.assign(out, stats);

  if (hasIncompleteUserData(out)) {
    console.log(`Incomplete data for user ${input.username}`);
    return null;
  }

  return out;
}

function handleRequest(req, res) {
  const requestPath = decodeRequestPath(req.url);
  if (requestPath === null) {
    sendNotFound(res, req.url);
    return;
  }

  if (requestPath === "/") {
    Promise.all(members.map((member) => extractAchievementInfo(member)))
      .then((entries) => entries.filter((item) => item !== null))
      .then((gamers) => nunjucks.render("templates/main.njk", { gamers }))
      .then((out) => {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(out);
      })
      .catch((error) => {
        console.log(error.message);
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        }
        res.end("Internal Server Error");
      });
    return;
  }

  const filePath = resolveStaticPath(requestPath);
  if (!filePath) {
    sendNotFound(res, req.url);
    return;
  }

  serveStatic(res, req.url, filePath);
}

const port = process.env.PORT ? process.env.PORT : 8080;
http.createServer(handleRequest).listen(port);
