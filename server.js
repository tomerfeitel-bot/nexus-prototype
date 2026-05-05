const http = require("http");
const fs = require("fs");
const path = require("path");

const host = "127.0.0.1";
const port = Number(process.env.PORT || 8000);
const root = __dirname;

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function decodeXml(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function getXmlTag(block, tagName) {
  const match = block.match(new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i"));
  return match ? decodeXml(match[1]).trim() : "";
}

function parseRssItems(xml) {
  return [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].slice(0, 20).map(([item]) => ({
    title: getXmlTag(item, "title"),
    link: getXmlTag(item, "link"),
    description: getXmlTag(item, "description"),
    content: getXmlTag(item, "content:encoded"),
    pubDate: getXmlTag(item, "pubDate")
  })).filter((item) => item.title && item.link);
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "NexusLocalDev/1.0",
      "Accept": "application/json,text/plain,*/*"
    }
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "NexusLocalDev/1.0",
      "Accept": "application/rss+xml,application/xml,text/xml,text/plain,*/*"
    }
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.text();
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function handleApiRequest(req, res, parsedUrl) {
  try {
    if (parsedUrl.pathname === "/api/reddit") {
      const query = parsedUrl.searchParams.get("q") || "";
      const redditUrl = new URL("https://www.reddit.com/search.json");
      redditUrl.searchParams.set("q", query);
      redditUrl.searchParams.set("sort", "top");
      redditUrl.searchParams.set("t", "month");
      redditUrl.searchParams.set("limit", "6");
      redditUrl.searchParams.set("raw_json", "1");
      sendJson(res, 200, await fetchJson(redditUrl));
      return true;
    }

    if (parsedUrl.pathname === "/api/rss") {
      const feedUrl = parsedUrl.searchParams.get("url") || "";
      if (!isHttpUrl(feedUrl)) {
        sendJson(res, 400, { items: [] });
        return true;
      }
      const xml = await fetchText(feedUrl);
      sendJson(res, 200, { items: parseRssItems(xml) });
      return true;
    }
  } catch (error) {
    sendJson(res, 502, { error: error.message, items: [] });
    return true;
  }

  return false;
}

http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${host}:${port}`);
  if (await handleApiRequest(req, res, parsedUrl)) {
    return;
  }

  const requestPath = decodeURIComponent(parsedUrl.pathname || "/");
  const relativePath = requestPath === "/" ? "index.html" : requestPath.replace(/^\/+/, "");
  const filePath = path.join(root, relativePath);

  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mimeTypes[extension] || "application/octet-stream"
    });
    res.end(data);
  });
}).listen(port, host, () => {
  console.log(`Nexus running at http://${host}:${port}`);
});
