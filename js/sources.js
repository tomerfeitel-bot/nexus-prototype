const NexusSources = (() => {
  const requestTimeoutMs = 9000;
  const redditSearchUrl = "https://www.reddit.com/search.json";
  const redditProxyUrl = "https://api.allorigins.win/raw?url=";
  const youtubeSearchUrl = "https://www.googleapis.com/youtube/v3/search";
  const rss2jsonUrl = "https://api.rss2json.com/v1/api.json";
  const commonsApiUrl = "https://commons.wikimedia.org/w/api.php";
  const unsplashSearchUrl = "https://api.unsplash.com/search/photos";
  const nasaSearchUrl = "https://images-api.nasa.gov/search";
  const hnSearchUrl = "https://hn.algolia.com/api/v1/search";
  const sourceErrors = [];

  const defaultNewsFeeds = [
    { name: "BBC World", url: "http://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "Reuters", url: "https://www.reutersagency.com/feed/?best-topics=world&post_type=best" },
    { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
    { name: "The Guardian", url: "https://www.theguardian.com/world/rss" },
    { name: "NPR", url: "https://feeds.npr.org/1004/rss.xml" },
    { name: "AP News", url: "https://apnews.com/hub/ap-top-news?output=rss" },
    { name: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index" },
  ];

  const scienceSpaceTerms = [
    "astronomy",
    "asteroid",
    "climate",
    "cosmos",
    "galaxy",
    "jupiter",
    "lunar",
    "mars",
    "nasa",
    "nebula",
    "orbit",
    "planet",
    "rocket",
    "satellite",
    "science",
    "solar",
    "space",
    "star",
  ];

  function getConfig() {
    return window.NEXUS_CONFIG || {};
  }

  function getOpeningFallbackData() {
    const element = document.getElementById("nexus-opening-fallback");
    if (!element) {
      return null;
    }

    try {
      return JSON.parse(element.textContent);
    } catch {
      return null;
    }
  }

  function normalizeError(error) {
    if (error?.name === "AbortError") {
      return "Request timed out.";
    }
    if (error instanceof TypeError) {
      return "The browser blocked this source request, likely because of CORS.";
    }
    return error?.message || "Source request failed.";
  }

  function reportSourceError(sourceName, error) {
    const message = `${sourceName}: ${normalizeError(error)}`;
    sourceErrors.push(message);
    console.warn(message);
    return message;
  }

  function clearSourceErrors() {
    sourceErrors.splice(0, sourceErrors.length);
  }

  function getSourceErrors() {
    return [...sourceErrors];
  }

  async function fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs || requestTimeoutMs);
    const { timeoutMs, reportErrors, ...fetchOptions } = options;
    void timeoutMs;
    void reportErrors;

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function fetchJson(path, errorLabel) {
    try {
      const response = await fetch(path);
      if (!response.ok) {
        throw new Error(`Unable to load ${errorLabel}.`);
      }
      return response.json();
    } catch (error) {
      const fallback = getOpeningFallbackData();
      if (fallback) {
        if (path.includes("trending")) {
          return fallback.trending;
        }
        if (path.includes("topics-seed")) {
          return fallback.topics;
        }
      }
      throw error;
    }
  }

  async function getJsonSafely(url, sourceName, options = {}) {
    try {
      const response = await fetchWithTimeout(url, options);
      return response.json();
    } catch (error) {
      if (options.reportErrors !== false) {
        reportSourceError(sourceName, error);
      }
      return null;
    }
  }

  function buildUrl(baseUrl, params) {
    const url = new URL(baseUrl, window.location.origin);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, value);
      }
    });
    return url.toString();
  }

  function stripHtml(value = "") {
    const element = document.createElement("div");
    element.innerHTML = value;
    return element.textContent.replace(/\s+/g, " ").trim();
  }

  function truncate(value = "", maxLength = 220) {
    const cleaned = String(value).replace(/\s+/g, " ").trim();
    if (cleaned.length <= maxLength) {
      return cleaned;
    }
    return `${cleaned.slice(0, maxLength - 1).trimEnd()}...`;
  }

  function keywordParts(topicQuery) {
    return String(topicQuery)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((part) => part.length > 2);
  }

  function isRelevantToQuery(item, topicQuery) {
    const keywords = keywordParts(topicQuery);
    if (!keywords.length) {
      return true;
    }

    const searchable = [
      item.title,
      item.description,
      item.content,
      item.snippet,
      item.source,
      item.channel,
    ].join(" ").toLowerCase();

    return keywords.some((keyword) => searchable.includes(keyword));
  }

  function uniqueByUrl(items) {
    const seen = new Set();
    return items.filter((item) => {
      const key = item.url || item.sourceUrl || item.imageUrl || item.pageUrl || item.title;
      if (!key || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  function randomImageBlockSize() {
    return Math.random() < 0.3 ? "hero" : "large";
  }

  function isScienceOrSpaceTopic(topicQuery) {
    const query = String(topicQuery).toLowerCase();
    return scienceSpaceTerms.some((term) => query.includes(term));
  }

  function getYoutubeApiKey(explicitApiKey) {
    const config = getConfig();
    return (
      explicitApiKey ||
      config.youtubeApiKey ||
      config.youtube?.apiKey ||
      config.youtube?.key ||
      config.apiKeys?.youtube ||
      ""
    );
  }

  function getUnsplashKey() {
    const config = getConfig();
    return (
      config.unsplashAccessKey ||
      config.unsplashQueryKey ||
      config.unsplash?.accessKey ||
      config.unsplash?.queryKey ||
      config.unsplash?.apiKey ||
      config.apiKeys?.unsplash ||
      ""
    );
  }

  async function fetchRedditSources(topicQuery) {
    const params = {
      q: topicQuery,
      sort: "top",
      t: "month",
      limit: "6",
      raw_json: "1",
    };
    const localUrl = buildUrl("/api/reddit", { q: topicQuery });
    const directUrl = buildUrl(redditSearchUrl, params);
    let data = window.location.protocol === "file:"
      ? null
      : await getJsonSafely(localUrl, "Reddit", { reportErrors: false });

    if (!data) {
      data = await getJsonSafely(directUrl, "Reddit", { reportErrors: false });
    }

    if (!data) {
      const proxiedUrl = `${redditProxyUrl}${encodeURIComponent(directUrl)}`;
      data = await getJsonSafely(proxiedUrl, "Reddit proxy", { reportErrors: false });
    }

    if (!data?.data?.children) {
      return [];
    }

    return data.data.children
      .map((child) => child.data)
      .filter(Boolean)
      .map((post) => ({
        type: "reddit",
        title: post.title,
        url: post.url_overridden_by_dest || `https://www.reddit.com${post.permalink}`,
        score: post.score || 0,
        comments: post.num_comments || 0,
        snippet: truncate(post.selftext || post.subreddit_name_prefixed || ""),
        blockSize: "small",
      }));
  }

  async function fetchYoutubeSources(topicQuery, apiKey) {
    const key = getYoutubeApiKey(apiKey);
    if (!key) {
      return [];
    }

    const data = await getJsonSafely(buildUrl(youtubeSearchUrl, {
      part: "snippet",
      q: topicQuery,
      key,
      type: "video",
      maxResults: "5",
      safeSearch: "moderate",
    }), "YouTube");

    if (!data?.items) {
      return [];
    }

    return data.items
      .filter((item) => item.id?.videoId && item.snippet)
      .map((item) => ({
        type: "youtube",
        title: item.snippet.title,
        url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
        channel: item.snippet.channelTitle,
        thumbnail: item.snippet.thumbnails?.high?.url || item.snippet.thumbnails?.medium?.url || null,
        snippet: truncate(item.snippet.description),
        blockSize: "large",
      }));
  }

  async function fetchNewsFeed(feed, topicQuery) {
    const url = window.location.protocol === "file:"
      ? buildUrl(rss2jsonUrl, { rss_url: feed.url, count: "10" })
      : buildUrl("/api/rss", { url: feed.url });
    const data = await getJsonSafely(url, feed.name, { reportErrors: false });

    if (!data?.items) {
      return [];
    }

    return data.items
      .filter((item) => isRelevantToQuery(item, topicQuery))
      .map((item) => ({
        type: "news",
        title: stripHtml(item.title),
        url: item.link,
        source: feed.name,
        date: item.pubDate || item.pubdate || null,
        snippet: truncate(stripHtml(item.description || item.content || "")),
        blockSize: "medium",
      }));
  }

  async function fetchNewsSources(topicQuery) {
    const configuredFeeds = getConfig().rssFeeds;
    const feeds = Array.isArray(configuredFeeds) && configuredFeeds.length
      ? configuredFeeds.map((feed) => (typeof feed === "string" ? { name: feed, url: feed } : feed))
      : defaultNewsFeeds;

    const results = await Promise.all(feeds.map((feed) => fetchNewsFeed(feed, topicQuery)));
    return uniqueByUrl(results.flat()).slice(0, 12);
  }

  async function fetchWikimediaImages(topicQuery) {
    const data = await getJsonSafely(buildUrl(commonsApiUrl, {
      action: "query",
      format: "json",
      origin: "*",
      generator: "search",
      gsrsearch: topicQuery,
      gsrnamespace: "6",
      gsrlimit: "8",
      prop: "imageinfo",
      iiprop: "url|extmetadata",
      iiurlwidth: "1200",
    }), "Wikimedia Commons");

    if (!data?.query?.pages) {
      return [];
    }

    return Object.values(data.query.pages)
      .map((page) => {
        const imageInfo = page.imageinfo?.[0];
        const meta = imageInfo?.extmetadata || {};
        const imageUrl = imageInfo?.thumburl || imageInfo?.url;
        if (!imageUrl) {
          return null;
        }
        return {
          type: "image",
          title: page.title.replace(/^File:/, ""),
          imageUrl,
          credit: stripHtml(meta.Artist?.value || meta.Credit?.value || "Wikimedia Commons"),
          sourceUrl: imageInfo.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
          url: imageInfo.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
          blockSize: randomImageBlockSize(),
        };
      })
      .filter(Boolean);
  }

  async function fetchUnsplashImages(topicQuery) {
    const key = getUnsplashKey();
    if (!key) {
      return [];
    }

    const data = await getJsonSafely(buildUrl(unsplashSearchUrl, {
      query: topicQuery,
      per_page: "6",
      orientation: "landscape",
      client_id: key,
    }), "Unsplash");

    if (!data?.results) {
      return [];
    }

    return data.results.map((photo) => ({
      type: "image",
      title: photo.alt_description || photo.description || `${topicQuery} image`,
      imageUrl: photo.urls?.regular || photo.urls?.full,
      credit: photo.user?.name ? `Unsplash / ${photo.user.name}` : "Unsplash",
      sourceUrl: photo.links?.html,
      url: photo.links?.html,
      blockSize: randomImageBlockSize(),
    })).filter((item) => item.imageUrl);
  }

  async function fetchNasaImages(topicQuery) {
    const data = await getJsonSafely(buildUrl(nasaSearchUrl, {
      q: topicQuery,
      media_type: "image",
    }), "NASA Images");

    if (!data?.collection?.items) {
      return [];
    }

    return data.collection.items.slice(0, 6).map((item) => {
      const imageUrl = item.links?.find((link) => link.href)?.href;
      return {
        type: "image",
        title: item.data?.[0]?.title || `${topicQuery} NASA image`,
        imageUrl,
        credit: "NASA Image and Video Library",
        sourceUrl: item.href,
        url: item.href,
        blockSize: randomImageBlockSize(),
      };
    }).filter((item) => item.imageUrl);
  }

  async function fetchImageSources(topicQuery) {
    const requests = [
      fetchWikimediaImages(topicQuery),
      fetchUnsplashImages(topicQuery),
    ];

    if (isScienceOrSpaceTopic(topicQuery)) {
      requests.push(fetchNasaImages(topicQuery));
    }

    const results = await Promise.all(requests);
    return uniqueByUrl(results.flat()).slice(0, 14);
  }

  async function fetchWikipediaSummary(topicQuery) {
    const data = await getJsonSafely(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topicQuery)}`,
      "Wikipedia"
    );

    if (!data || data.type === "disambiguation") {
      return null;
    }

    return {
      type: "wikipedia",
      extract: data.extract || "",
      pageUrl: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(topicQuery)}`,
      thumbnail: data.thumbnail?.source || null,
      blockSize: "medium",
    };
  }

  async function fetchHackerNewsSources(topicQuery) {
    const data = await getJsonSafely(buildUrl(hnSearchUrl, {
      query: topicQuery,
      tags: "story",
      hitsPerPage: "3",
    }), "Hacker News");

    if (!data?.hits) {
      return [];
    }

    return data.hits.slice(0, 3).map((hit) => ({
      type: "hackernews",
      title: hit.title || hit.story_title,
      url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
      points: hit.points || 0,
      comments: hit.num_comments || 0,
      blockSize: "small",
    })).filter((item) => item.title && item.url);
  }

  function shuffle(items) {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    }
    return copy;
  }

  function alternateBlocks(items) {
    const buckets = {
      image: shuffle(items.filter((item) => item.type === "image")),
      large: shuffle(items.filter((item) => item.type !== "image" && item.blockSize === "large")),
      medium: shuffle(items.filter((item) => item.type !== "image" && item.blockSize === "medium")),
      small: shuffle(items.filter((item) => item.type !== "image" && item.blockSize === "small")),
    };
    const ordered = [];

    while (buckets.image.length || buckets.large.length || buckets.medium.length || buckets.small.length) {
      const last = ordered[ordered.length - 1];
      const options = [
        buckets.medium,
        buckets.small,
        buckets.large,
        last?.type === "image" ? [] : buckets.image,
      ].filter((bucket) => bucket.length);

      if (!options.length) {
        ordered.push(buckets.image.shift());
        continue;
      }

      options.sort((left, right) => right.length - left.length);
      ordered.push(options[0].shift());
    }

    return ordered.filter(Boolean);
  }

  function reportAggregateProgress(options, message) {
    options?.onProgress?.(message);
    window.dispatchEvent(
      new CustomEvent("nexus:sources-progress", {
        detail: { message },
      })
    );
  }

  async function aggregateSources(topicQuery, options = {}) {
    clearSourceErrors();
    const youtubeKey = getYoutubeApiKey();

    reportAggregateProgress(options, "Pulling Reddit posts...");
    const reddit = await fetchRedditSources(topicQuery);

    reportAggregateProgress(options, "Searching YouTube...");
    const youtube = await fetchYoutubeSources(topicQuery, youtubeKey);

    reportAggregateProgress(options, "Scanning news feeds...");
    const [news, wikipedia, hackernews] = await Promise.all([
      fetchNewsSources(topicQuery),
      fetchWikipediaSummary(topicQuery),
      fetchHackerNewsSources(topicQuery),
    ]);

    reportAggregateProgress(options, "Gathering images from Wikimedia & Unsplash...");
    const images = await fetchImageSources(topicQuery);

    return alternateBlocks(uniqueByUrl([
      ...reddit,
      ...youtube,
      ...news,
      ...images,
      ...(wikipedia ? [wikipedia] : []),
      ...hackernews,
    ].map((item) => ({
      ...item,
      blockSize: item.blockSize || "medium",
    }))));
  }

  async function getTrendingTopics() {
    return fetchJson("data/trending.json", "trending topics");
  }

  async function getSeedTopics() {
    return fetchJson("data/topics-seed.json", "seed topics");
  }

  async function getTrendingTopicDetails() {
    const [trendingIds, seedTopics] = await Promise.all([getTrendingTopics(), getSeedTopics()]);
    const byId = new Map(seedTopics.map((topic) => [topic.id, topic]));

    return trendingIds.map((id) => {
      const topic = byId.get(id);
      if (!topic) {
        throw new Error(`Trending topic "${id}" is missing from data/topics-seed.json.`);
      }
      return topic;
    });
  }

  function getSourceByType(topic, type) {
    return topic.sources.find((source) => source.type === type);
  }

  function getSourcesByType(topic, type) {
    return topic.sources.filter((source) => source.type === type);
  }

  function parseYouTubeVideoId(url) {
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.hostname === "youtu.be") {
        return parsedUrl.pathname.slice(1);
      }
      if (parsedUrl.hostname.includes("youtube.com")) {
        return parsedUrl.searchParams.get("v");
      }
    } catch {
      return null;
    }
    return null;
  }

  function getYouTubeThumbnail(sourceOrUrl) {
    if (sourceOrUrl?.imageUrl) {
      return sourceOrUrl.imageUrl;
    }
    const url = typeof sourceOrUrl === "string" ? sourceOrUrl : sourceOrUrl?.url;
    const videoId = parseYouTubeVideoId(url);
    if (!videoId) {
      return null;
    }
    return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  }

  function getWikipediaPageTitle(source) {
    try {
      const parsedUrl = new URL(source.url);
      const rawTitle = parsedUrl.pathname.split("/").pop();
      return rawTitle ? decodeURIComponent(rawTitle).replace(/_/g, " ") : source.title;
    } catch {
      return source.title;
    }
  }

  async function getWikipediaSummary(source) {
    const pageTitle = getWikipediaPageTitle(source);
    const summary = await fetchWikipediaSummary(pageTitle);

    return {
      quote: summary?.extract || source.title,
      imageUrl: summary?.thumbnail || null,
      sourceTitle: source.title,
      sourceUrl: source.url,
    };
  }

  return {
    fetchRedditSources,
    fetchYoutubeSources,
    fetchNewsSources,
    fetchImageSources,
    fetchWikipediaSummary,
    fetchHackerNewsSources,
    aggregateSources,
    getSourceErrors,
    getTrendingTopics,
    getSeedTopics,
    getTrendingTopicDetails,
    getSourceByType,
    getSourcesByType,
    getYouTubeThumbnail,
    getWikipediaSummary,
  };
})();
