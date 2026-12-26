let convert = require("xml-js");
let axios = require("axios");
let http = require("http");
let fs = require("fs");
let nunjucks = require("nunjucks");
let members = require("./members.json");

let server = http.createServer(function (req, res) {
  if (req.url == "/") {
    res.writeHead(200, { "Content-Type": "text/html" });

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
      .catch((error) => console.log(error.message));
  } else {
    fs.readFile(__dirname + req.url, function (err, data) {
      if (err) {
        res.writeHead(404);
        res.end(`Invalid Request to ${req.url}`);
      } else {
        res.writeHead(200);
        res.end(data);
      }
    });
  }
});

let port = 0;
if (process.env.PORT) {
  port = process.env.PORT;
} else {
  port = 8080;
}
server.listen(port);

async function extractAchievementInfo(input) {
  const profileUrl = `https://steamcommunity.com/profiles/${input.steamID}/?xml=1`;
  const statsUrl = `https://steamcommunity.com/profiles/${input.steamID}/stats/${input.gameID}/?xml=1`;
  const [profileResult, statsResult] = await Promise.allSettled([
    axios.get(profileUrl),
    axios.get(statsUrl),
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

  if (profileResult.status === "fulfilled" && profileResult.value.status === 200) {
    try {
      const profile = convert.xml2js(profileResult.value.data);
      const elements = profile.elements[0].elements || [];
      const avatarNode = elements.find((el) => el.name === "avatarMedium");
      const avatarFallback = elements.find((el) => el.name === "avatarIcon");
      const avatarFull = elements.find((el) => el.name === "avatarFull");
      const node = avatarNode || avatarFallback || avatarFull;
      if (node && node.elements && node.elements[0]) {
        out.avatar = node.elements[0].cdata || node.elements[0].text || "";
      }
    } catch (error) {
      console.log(`Failed to find profile avatar for user ${input.username}`);
      console.error(error);
    }
  } else {
    console.log(`Failed to fetch profile for user ${input.username}`);
  }

  if (statsResult.status === "fulfilled" && statsResult.value.status === 200) {
    try {
      const xml = statsResult.value.data;
      let steamProfile = convert.xml2js(xml);
      let achievements = steamProfile.elements[0].elements[5].elements;

      achievements.forEach((achievement) => {
        if (
          achievement.elements[2].elements[0].cdata == input.achievementName
        ) {
          out.complete = achievement.attributes.closed;
          out.iconComplete = achievement.elements[0].elements[0].cdata;
          out.iconIncomplete = achievement.elements[1].elements[0].cdata;
          out.description = achievement.elements[4].elements[0].cdata;
          out.gameIcon =
            steamProfile.elements[0].elements[2].elements[4].elements[0].cdata;
          out.gameName =
            steamProfile.elements[0].elements[2].elements[1].elements[0].cdata;
        }
      });
    } catch (error) {
      console.log(`Failed to find achievement for user ${input.username}`);
      console.error(error);
    }
    if (out.complete == 0) out.complete = false;
    if (out.complete == 1) out.complete = true;
  } else {
    out.description = "Failed to access steam";
  }
  return out;
}
