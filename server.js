let convert = require("xml-js");
let axios = require("axios");
let http = require("http");
let fs = require("fs");
let path = require("path");
let nunjucks = require("nunjucks");
let members = require("./members.json");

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

let server = http.createServer(function (req, res) {
  const requestPath = decodeRequestPath(req.url);
  if (requestPath === null) {
    sendNotFound(res, req.url);
    return;
  }

  if (requestPath === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });

    let promiseTable = [];
    members.forEach(function (member) {
      promiseTable.push(extractAchievementInfo(member));
    });

    Promise.all(promiseTable)
      .then((entries) => {
        entries = entries.filter((item) => item.gameIcon !== "");
        let out = nunjucks.render("templates/main.njk", { gamers: entries });
        res.write(out);
        res.end();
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

  fs.readFile(filePath, function (err, data) {
    if (err) {
      sendNotFound(res, req.url);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = CONTENT_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});

let port = 0;
if (process.env.PORT) {
  port = process.env.PORT;
} else {
  port = 8080;
}
server.listen(port);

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

async function extractAchievementInfo(input) {
  const profileUrl = `https://steamcommunity.com/profiles/${input.steamID}/?xml=1`;
  const statsUrl = `https://steamcommunity.com/profiles/${input.steamID}/stats/${input.gameID}/?xml=1`;
  const [profileXml, statsXml] = await Promise.all([
    fetchXml(profileUrl),
    fetchXml(statsUrl),
  ]);

  let out = {
    complete: 0,
    iconComplete: "",
    iconIncomplete: "",
    name: input.achievementName,
    description: "",
    gameIcon: "",
    gameName: "",
    username: input.username,
    avatar: "",
    steamID: input.steamID,
    gameID: input.gameID,
  };

  if (profileXml) {
    try {
      const profile = convert.xml2js(profileXml);
      const profileRoot =
        findChild(profile, "profile") || getChildren(profile)[0];
      const avatar = getText(findChild(profileRoot, "avatarMedium"));
      if (avatar) out.avatar = avatar;
    } catch (error) {
      console.log(`Failed to find profile avatar for user ${input.username}`);
      console.error(error);
    }
  } else {
    console.log(`Failed to fetch profile for user ${input.username}`);
  }

  if (statsXml) {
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
          out.complete = achievement.attributes && achievement.attributes.closed;
          out.iconComplete = getText(findChild(achievement, "iconClosed"));
          out.iconIncomplete = getText(findChild(achievement, "iconOpen"));
          out.description = getText(findChild(achievement, "description"));
          out.gameIcon =
            getText(findChild(gameNode, "gameIcon")) ||
            getText(findChild(gameNode, "gameLogo"));
          out.gameName = getText(findChild(gameNode, "gameName"));
        }
      });
    } catch (error) {
      console.log(`Failed to find achievement for user ${input.username}`);
      console.error(error);
    }
    out.complete = out.complete == 1 ? true : false;
  } else {
    out.description = "Failed to access steam";
  }

  return out;
}
