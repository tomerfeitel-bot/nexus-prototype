const NexusRender = (() => {
  function clear(element) {
    element.replaceChildren();
  }

  function truncate(text, maxLength) {
    if (text.length <= maxLength) {
      return text;
    }
    return `${text.slice(0, maxLength - 1).trimEnd()}...`;
  }

  function buildCollageImages(topic, wikiSummary) {
    const imageSources = [];
    const seenImages = new Set();
    [...NexusSources.getSourcesByType(topic, "image").map((source) => source.imageUrl), wikiSummary.imageUrl]
      .filter(Boolean)
      .forEach((sourceUrl) => {
        if (!seenImages.has(sourceUrl)) {
          seenImages.add(sourceUrl);
          imageSources.push(sourceUrl);
        }
      });

    const baseImage = imageSources[0];
    if (!baseImage) {
      throw new Error(`Topic "${topic.id}" is missing an image source with imageUrl.`);
    }

    return imageSources.slice(0, 4);
  }

  function attachParallax(card) {
    card.addEventListener("mousemove", (event) => {
      const rect = card.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      card.style.setProperty("--px", x.toFixed(3));
      card.style.setProperty("--py", y.toFixed(3));
    });

    card.addEventListener("mouseleave", () => {
      card.style.setProperty("--px", "0");
      card.style.setProperty("--py", "0");
    });
  }

  function getUrlParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function getHostName(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "source";
    }
  }

  function getSourceName(source) {
    if (source.sourceName) {
      return source.sourceName;
    }
    if (source.channel) {
      return source.channel;
    }
    if (source.type === "youtube") {
      return "YouTube";
    }
    if (source.type === "wikipedia") {
      return "Wikipedia";
    }
    if (source.type === "hackernews") {
      return "Hacker News";
    }
    if (source.type === "reddit") {
      return "Reddit";
    }
    if (source.type === "nasa") {
      return "NASA";
    }
    return getHostName(source.url);
  }

  function hashText(text) {
    return [...text].reduce((total, char) => total + char.charCodeAt(0), 0);
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  function createElement(tagName, className, textContent) {
    const element = document.createElement(tagName);
    if (className) {
      element.className = className;
    }
    if (textContent !== undefined) {
      element.textContent = textContent;
    }
    return element;
  }

  function getTopicStorySources(topic, maxItems = 3) {
    return (topic.sources || [])
      .filter((source) => source.type !== "image" && source.title)
      .slice(0, maxItems);
  }

  const lazyImageObserver = "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        const image = entry.target;
        lazyImageObserver.unobserve(image);
        const sourceUrl = image.dataset.src;
        if (!sourceUrl) {
          return;
        }
        image.src = sourceUrl;
      });
    }, { rootMargin: "200px 0px" })
    : null;

  function sourceTypeLabel(value) {
    return String(value || "source").replace(/-/g, " ").toUpperCase();
  }

  function sourceTypeNoun(value) {
    const labels = {
      hackernews: "thread",
      image: "image",
      nasa: "image",
      news: "article",
      reddit: "thread",
      wikipedia: "reference",
      youtube: "video",
    };
    return labels[value] || "source";
  }

  function createLazyImage(src, alt, className, sourceType = "image") {
    const image = document.createElement("img");
    if (className) {
      image.className = className;
    }
    image.alt = alt || "";
    image.loading = "lazy";
    image.decoding = "async";
    image.dataset.src = src;
    image.dataset.sourceType = sourceTypeLabel(sourceType);
    image.addEventListener("load", () => {
      image.classList.add("is-loaded");
    });
    image.addEventListener("error", () => {
      image.classList.add("is-broken");
      image.removeAttribute("src");
      image.parentElement?.classList.add("image-failed");
      if (image.parentElement && !image.parentElement.dataset.fallbackLabel) {
        image.parentElement.dataset.fallbackLabel = image.dataset.sourceType;
      }
    });
    if (src && lazyImageObserver) {
      lazyImageObserver.observe(image);
    } else if (src) {
      image.src = src;
    }
    return image;
  }

  function loadImageNow(image) {
    if (!image?.dataset?.src) {
      return;
    }
    image.src = image.dataset.src;
  }

  function createEmptyState(message) {
    const state = createElement("p", "empty-state", message);
    state.setAttribute("role", "status");
    return state;
  }

  function setEmptyStateVisibility(state, isVisible) {
    if (!state) {
      return;
    }
    state.hidden = !isVisible;
  }

  function debounce(callback, delay = 260) {
    let timeoutId = null;
    return (...args) => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => callback(...args), delay);
    };
  }

  function withTimeout(promise, timeoutMs, fallbackValue) {
    let timeoutId = null;
    const timeout = new Promise((resolve) => {
      timeoutId = window.setTimeout(() => resolve(fallbackValue), timeoutMs);
    });

    return Promise.race([promise, timeout]).finally(() => {
      window.clearTimeout(timeoutId);
    });
  }

  function hasDatabaseClient() {
    return typeof NexusDB !== "undefined";
  }

  function getDbTopics() {
    if (!hasDatabaseClient()) {
      return Promise.resolve([]);
    }
    return withTimeout(NexusDB.getTopics().catch(() => []), 1400, []);
  }

  function getDbQuestionsForTopic(topicId) {
    if (!hasDatabaseClient()) {
      return Promise.resolve([]);
    }
    return withTimeout(NexusDB.getQuestionsForTopic(topicId).catch(() => []), 1400, []);
  }

  function getDbPostsForTopic(topicId) {
    if (!hasDatabaseClient()) {
      return Promise.resolve([]);
    }
    return withTimeout(NexusDB.getPostsForTopic(topicId).catch(() => []), 1400, []);
  }

  function friendlySourceError(message) {
    const [rawName] = String(message || "").split(":");
    const name = rawName || "a source";
    const displayName = name === "Hacker News" ? "Hacker News" : name;
    return `couldn't reach ${displayName} right now — showing other sources`;
  }

  function renderSourceErrorNotices(container) {
    const errors = typeof NexusSources.getSourceErrors === "function" ? NexusSources.getSourceErrors() : [];
    if (!errors.length) {
      return;
    }
    const list = createElement("section", "source-error-list");
    list.setAttribute("aria-label", "Source warnings");
    [...new Set(errors.map(friendlySourceError))].forEach((message) => {
      list.append(createElement("p", "source-error", message));
    });
    container.append(list);
  }

  function addFooter(container) {
    if (!container || container.querySelector(".site-footer")) {
      return;
    }
    const footer = createElement("footer", "site-footer", "Nexus · powered by Puter for AI · open source");
    container.append(footer);
  }

  function createTopBar(activePage = "") {
    const topBar = createElement("header", "top-bar");
    const logo = document.createElement("a");
    logo.className = "nexus-logo";
    logo.href = "index.html";
    logo.setAttribute("aria-label", "Nexus home");
    logo.textContent = "NEXUS";

    const searchShell = createElement("label", "search-shell");
    searchShell.setAttribute("aria-label", "Search topics");
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "Search topics";
    searchShell.append(input);

    const mapLink = document.createElement("a");
    mapLink.className = activePage === "map" ? "map-button active" : "map-button";
    mapLink.href = "map.html";
    mapLink.textContent = "map";
    if (activePage === "map") {
      mapLink.setAttribute("aria-current", "page");
    }

    topBar.append(logo, searchShell, mapLink);
    return topBar;
  }

  function clearStoredMapLayout() {
    NexusState.remove("map:layout");
  }

  function ensureUniqueTopicId(topicId, allTopicIds) {
    let uniqueId = topicId;
    let suffix = 2;
    while (allTopicIds.includes(uniqueId)) {
      uniqueId = `${topicId}-${suffix}`;
      suffix += 1;
    }
    return uniqueId;
  }

  function createTopicBuildOverlay() {
    const existingOverlay = document.querySelector(".topic-build-overlay");
    existingOverlay?.remove();

    const overlay = createElement("section", "topic-build-overlay");
    overlay.setAttribute("role", "status");
    overlay.setAttribute("aria-live", "polite");
    const panel = createElement("article", "topic-build-panel");
    const title = createElement("h2", null, "Building your topic…");
    const progress = createElement("p", "topic-build-progress", "searching the web…");
    const detail = createElement("p", "topic-build-detail", "Pulling sources from Reddit…");
    panel.append(title, progress, detail);
    overlay.append(panel);
    document.body.append(overlay);

    return {
      setProgress(message) {
        progress.textContent = message;
      },
      setDetail(message) {
        detail.textContent = message;
      },
      setError(message) {
        overlay.classList.add("has-error");
        progress.textContent = "Topic build failed.";
        detail.textContent = message;
      },
      close() {
        overlay.remove();
      },
    };
  }

  function mapSourceProgressText(message) {
    const progressMessages = {
      "Pulling Reddit posts...": "Pulling sources from Reddit…",
      "Searching YouTube...": "Searching YouTube for explainers…",
      "Scanning news feeds...": "Scanning news feeds for recent coverage…",
      "Gathering images from Wikimedia & Unsplash...": "Gathering images from Wikimedia and Unsplash…",
    };
    return progressMessages[message] || message;
  }

  function createStoredQuestion(topicId, questionText, result, sources) {
    const citedSources = result.citations.map((sourceIndex) => sources[sourceIndex]).filter(Boolean);
    return {
      id: `q-${topicId}-${Date.now()}`,
      text: questionText,
      askedBy: "you",
      answer: result.answer,
      sources: citedSources,
      sourceIndices: result.citations,
      createdAt: new Date().toISOString(),
    };
  }

  async function getPuterIdentity() {
    try {
      const user = await window.puter?.auth?.getUser?.();
      return user?.uuid || user?.id || user?.username || "anon";
    } catch {
      return "anon";
    }
  }

  async function ensureTopicForWrite(topic) {
    await NexusDB.createTopic({
      id: topic.id,
      name: topic.name,
      description: topic.description || "",
      connections: topic.connections || [],
      sources: topic.sources || [],
      createdBy: topic.createdBy || "seed",
    });
  }

  function mergeByKey(primaryItems, fallbackItems, getKey) {
    const seen = new Set();
    return [...primaryItems, ...fallbackItems].filter((item) => {
      const key = getKey(item);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  async function buildConfirmedTopic(queryText, topicCatalog) {
    const overlay = createTopicBuildOverlay();

    try {
      const sources = await NexusSources.aggregateSources(queryText, {
        onProgress: (message) => overlay.setProgress(mapSourceProgressText(message)),
      });
      if (!sources.length) {
        throw new Error("No sources were found for this topic. Check source API keys and try a more specific query.");
      }

      overlay.setProgress("Asking Claude to summarize…");
      const sourceErrors = NexusSources.getSourceErrors();
      if (sourceErrors.length) {
        overlay.setDetail([...new Set(sourceErrors.map(friendlySourceError))].join(" "));
      } else {
        overlay.setDetail("Naming the topic, choosing map connections, and writing the first answer.");
      }
      const topic = await NexusAI.buildTopicMetadata(queryText, sources, topicCatalog);
      topic.sources = sources;
      topic.id = ensureUniqueTopicId(topic.id, topicCatalog.map((item) => item.id));
      topic.nodeSize = topic.connections.length;

      const answerResult = await NexusAI.askGroundedQuestion(queryText, sources);
      const firstQuestion = createStoredQuestion(topic.id, queryText, answerResult, sources);
      topic.questions = [firstQuestion];

      topic.createdBy = await getPuterIdentity();
      const savedTopic = await NexusDB.createTopic(topic);
      if (savedTopic.sourcesPersisted === false && topic.sources.length) {
        throw new Error("Supabase saved the topic without sources. Run the one-time seed/schema SQL so topics.sources exists.");
      }
      await NexusDB.createQuestion(topic.id, {
        ...firstQuestion,
        askedBy: topic.createdBy,
      });
      clearStoredMapLayout();
      window.location.href = `topic.html?id=${encodeURIComponent(topic.id)}`;
    } catch (error) {
      overlay.setError(error.message || "Unable to build this topic right now.");
      window.setTimeout(() => overlay.close(), 6000);
      throw error;
    }
  }

  async function getAllTopics() {
    const [seedTopics, dbTopics] = await Promise.all([
      NexusSources.getSeedTopics(),
      getDbTopics(),
    ]);
    const byId = new Map(seedTopics.map((topic) => [topic.id, { ...topic }]));

    dbTopics.forEach((dbTopic) => {
      const seedTopic = byId.get(dbTopic.id);
      byId.set(dbTopic.id, {
        ...(seedTopic || {}),
        ...dbTopic,
        sources: dbTopic.sources?.length ? dbTopic.sources : (seedTopic?.sources || []),
        questions: dbTopic.questions?.length ? dbTopic.questions : (seedTopic?.questions || []),
        posts: dbTopic.posts?.length ? dbTopic.posts : (seedTopic?.posts || []),
        connections: dbTopic.connections?.length ? dbTopic.connections : (seedTopic?.connections || []),
      });
    });

    return Array.from(byId.values()).map((topic) => ({
      ...topic,
      nodeSize: (topic.connections || []).length,
    }));
  }

  function findTopicByIdOrName(topics, topic) {
    const candidateId = topic.id;
    const candidateNameId = topic.name.toLowerCase().replace(/['"]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return topics.find((item) => (
      item.id === candidateId ||
      item.id === candidateNameId ||
      item.name.toLowerCase() === topic.name.toLowerCase()
    ));
  }

  function showCreateTopicModal(topic, onConfirm) {
    const existingModal = document.querySelector(".search-modal-backdrop");
    existingModal?.remove();

    const backdrop = createElement("section", "search-modal-backdrop");
    const dialog = createElement("article", "search-modal");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    const title = createElement("h2", null, `Create new topic ${topic.name}?`);
    const actions = createElement("div", "search-modal-actions");
    const cancel = createElement("button", "search-modal-secondary", "Cancel");
    const confirm = createElement("button", "search-modal-primary", "Create topic");
    cancel.type = "button";
    confirm.type = "button";
    actions.append(cancel, confirm);
    dialog.append(title, actions);
    backdrop.append(dialog);
    document.body.append(backdrop);

    cancel.addEventListener("click", () => backdrop.remove());
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) {
        backdrop.remove();
      }
    });
    confirm.addEventListener("click", () => {
      backdrop.remove();
      onConfirm();
    });
  }

  function setSearchThinking(searchShell, isThinking) {
    const input = searchShell.querySelector("input");
    searchShell.classList.toggle("search-thinking", isThinking);
    if (input) {
      input.disabled = isThinking;
      input.dataset.previousPlaceholder ||= input.placeholder;
      input.placeholder = isThinking ? "Thinking…" : input.dataset.previousPlaceholder;
    }
  }

  function setSearchError(searchShell, message) {
    searchShell.dataset.error = message;
    window.setTimeout(() => {
      if (searchShell.dataset.error === message) {
        delete searchShell.dataset.error;
      }
    }, 5000);
  }

  async function submitSearch(searchShell) {
    const input = searchShell.querySelector("input");
    const queryText = input?.value.trim();
    if (!queryText) {
      return;
    }

    setSearchThinking(searchShell, true);
    try {
      const allTopics = await getAllTopics();
      const topicCatalog = allTopics.map((topic) => ({ id: topic.id, name: topic.name }));
      const result = await NexusAI.resolveQuery(queryText, topicCatalog);
      if (result.matched) {
        const params = new URLSearchParams({ id: result.topicId });
        if (result.treatAsQuestion) {
          params.set("question", queryText);
        }
        window.location.href = `topic.html?${params.toString()}`;
        return;
      }

      const suggestedTopic = result.suggestedNewTopic || { id: queryText, name: queryText };
      const existingTopic = findTopicByIdOrName(allTopics, suggestedTopic);
      if (existingTopic) {
        const params = new URLSearchParams({ id: existingTopic.id });
        if (result.treatAsQuestion) {
          params.set("question", queryText);
        }
        window.location.href = `topic.html?${params.toString()}`;
        return;
      }
      suggestedTopic.id = ensureUniqueTopicId(suggestedTopic.id, topicCatalog.map((topic) => topic.id));
      showCreateTopicModal(suggestedTopic, async () => {
        setSearchThinking(searchShell, true);
        try {
          await buildConfirmedTopic(queryText, topicCatalog);
        } catch (error) {
          setSearchError(searchShell, error.message || "Topic build failed. Try again.");
          setSearchThinking(searchShell, false);
        }
      });
    } catch (error) {
      setSearchError(searchShell, error.message || "Search failed. Try again.");
    } finally {
      setSearchThinking(searchShell, false);
    }
  }

  function initSearchBars() {
    document.querySelectorAll(".search-shell").forEach((searchShell) => {
      if (searchShell.dataset.searchReady === "true") {
        return;
      }
      searchShell.dataset.searchReady = "true";
      const input = searchShell.querySelector("input");
      const debouncedSubmit = debounce(() => submitSearch(searchShell));
      input?.removeAttribute("readonly");
      input?.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          debouncedSubmit();
        }
      });
    });
  }

  function getBlockSize(source) {
    if (source.type === "wikipedia") {
      return "large";
    }
    return source.blockSize || "medium";
  }

  function getTilt(index) {
    const tilts = ["-1.2deg", "0.8deg", "-0.5deg", "1.3deg", "-0.9deg", "0.6deg"];
    return tilts[index % tilts.length];
  }

  function isImageSource(source) {
    return (source.type === "image" || source.type === "nasa") && source.imageUrl;
  }

  function isTextSource(source) {
    return ["news", "reddit", "hackernews", "wikipedia"].includes(source.type);
  }

  function getOrderedSources(topic) {
    const preferredOrder = ["image", "news", "reddit", "youtube", "wikipedia", "hackernews", "nasa"];
    const remaining = [...topic.sources].sort((a, b) => {
      const aIndex = preferredOrder.indexOf(a.type);
      const bIndex = preferredOrder.indexOf(b.type);
      return (aIndex === -1 ? 99 : aIndex) - (bIndex === -1 ? 99 : bIndex);
    });
    const ordered = [];

    while (remaining.length) {
      const candidateIndex = remaining.findIndex((source) => {
        const previous = ordered[ordered.length - 1];
        const previousTwo = ordered.slice(-2);
        const wouldPairImages = previous && isImageSource(previous) && isImageSource(source);
        const wouldMakeThreeText =
          isTextSource(source) && previousTwo.length === 2 && previousTwo.every(isTextSource);
        return !wouldPairImages && !wouldMakeThreeText;
      });

      ordered.push(remaining.splice(candidateIndex === -1 ? 0 : candidateIndex, 1)[0]);
    }

    return ordered;
  }

  function createSourceLink(source, className) {
    const link = document.createElement("a");
    link.className = className;
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  function createImageBlock(source, index) {
    const block = createSourceLink(source, `source-block image-block ${getBlockSize(source)}`);
    block.style.setProperty("--tilt", getTilt(index));
    block.dataset.fallbackLabel = sourceTypeLabel(source.type);

    const image = createLazyImage(source.imageUrl, source.title, null, source.type);
    loadImageNow(image);

    const meta = createElement("p", "photo-meta", `${getSourceName(source)} / ${source.title}`);
    block.append(image, meta);
    return block;
  }

  function createVideoBlock(source, index) {
    const block = createSourceLink(source, `source-block video-block ${getBlockSize(source)}`);
    block.style.setProperty("--tilt", getTilt(index));
    block.dataset.fallbackLabel = "YOUTUBE";

    const image = createLazyImage(NexusSources.getYouTubeThumbnail(source), source.title, null, "youtube");
    loadImageNow(image);

    const meta = createElement("p", "video-meta", `${source.title} / ${getSourceName(source)}`);
    block.append(image, meta);
    return block;
  }

  function createArticleBlock(source, index) {
    const block = createSourceLink(source, `source-block article-block ${getBlockSize(source)}`);
    block.style.setProperty("--tilt", getTilt(index));

    const kicker = createElement("p", "source-kicker", `${getSourceName(source)} / ${sourceTypeNoun(source.type)}`);
    const title = createElement("h2", "source-title", source.title);
    const lede = createElement(
      "p",
      "source-lede",
      source.lede || getHostName(source.url)
    );

    block.append(kicker, title, lede);
    return block;
  }

  function createDiscussionBlock(source, index) {
    const block = createSourceLink(source, `source-block discussion-block ${getBlockSize(source)}`);
    block.style.setProperty("--tilt", getTilt(index));

    const count = source.points || source.upvotes || 80 + (hashText(source.title) % 900);
    const statLabel = source.type === "hackernews" ? `${count} points` : `${count} upvotes`;
    const stat = createElement("p", "discussion-stat", statLabel);
    const kicker = createElement("p", "source-kicker", getSourceName(source));
    const title = createElement("h2", "source-title", source.title);
    const snippet = createElement(
      "p",
      "source-lede",
      source.topComment || `Top comment: ${truncate(source.title, 92)}`
    );

    block.append(kicker, title, snippet, stat);
    return block;
  }

  function createQuoteBlock(source, index) {
    const block = createSourceLink(source, `source-block quote-block ${getBlockSize(source)}`);
    block.style.setProperty("--tilt", getTilt(index));

    const quote = document.createElement("blockquote");
    quote.textContent = source.quote || source.excerpt || source.title;
    const attribution = createElement("p", "quote-attribution", `${getSourceName(source)} / ${getHostName(source.url)}`);

    block.append(quote, attribution);
    return block;
  }

  function createSourceBlock(topic, source, index) {
    if (isImageSource(source)) {
      return createImageBlock(source, index);
    }
    if (source.type === "youtube") {
      return createVideoBlock(source, index);
    }
    if (source.type === "news") {
      return createArticleBlock(source, index);
    }
    if (source.type === "reddit" || source.type === "hackernews") {
      return createDiscussionBlock(source, index);
    }
    if (source.type === "wikipedia") {
      return createQuoteBlock(source, index);
    }
    return createArticleBlock(source, index);
  }

  function observeCollageBlocks(container) {
    const blocks = [...container.querySelectorAll(".source-block")];
    blocks.forEach((block, index) => {
      block.style.setProperty("--reveal-delay", `${Math.min(index * 45, 360)}ms`);
    });
    if (!("IntersectionObserver" in window)) {
      blocks.forEach((block) => block.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
    blocks.forEach((block) => observer.observe(block));
  }

  function createQuestionItem(question) {
    const item = createElement("article", "qa-item");
    const meta = createElement("p", "qa-meta", `${question.askedBy || "anonymous"} asked`);
    const prompt = createElement("h3", "qa-question", question.text);
    const answer = createElement("p", "qa-answer", question.answer);
    const citations = createElement("div", "citation-row");

    const questionSources = question.sources || [];
    questionSources.forEach((source, index) => {
      const chip = document.createElement("a");
      chip.className = "citation-chip";
      chip.href = source.url;
      chip.target = "_blank";
      chip.rel = "noopener noreferrer";
      chip.textContent = source.title || `Source ${index + 1}`;
      citations.append(chip);
    });

    item.append(meta, prompt, answer, citations);
    return item;
  }

  function createQuestionShell(questionText) {
    const item = createElement("article", "qa-item");
    const meta = createElement("p", "qa-meta", "you asked");
    const prompt = createElement("h3", "qa-question", questionText);
    const answer = createElement("p", "qa-answer", "");
    const citations = createElement("div", "citation-row");
    item.append(meta, prompt, answer, citations);
    return { item, answer, citations };
  }

  function renderCitationChips(container, sources) {
    clear(container);
    sources.forEach((source, index) => {
      if (!source?.url) {
        return;
      }
      const chip = document.createElement("a");
      chip.className = "citation-chip";
      chip.href = source.url;
      chip.target = "_blank";
      chip.rel = "noopener noreferrer";
      chip.textContent = source.title || `Source ${index + 1}`;
      container.append(chip);
    });
  }

  function setQaStatus(statusElement, message, type = "loading") {
    statusElement.textContent = message;
    statusElement.className = `qa-status qa-status-${type}`;
  }

  function clearQaStatus(statusElement) {
    statusElement.textContent = "";
    statusElement.className = "qa-status";
  }

  function isPuterSignInError(error) {
    const message = String(error?.message || error || "").toLowerCase();
    return (
      message.includes("sign") ||
      message.includes("auth") ||
      message.includes("login") ||
      message.includes("cancel") ||
      message.includes("popup") ||
      message.includes("permission")
    );
  }

  function createFloatingAskWidget(topic, postList, postEmpty, createSavedQuestionPost = null) {
    document.querySelector(".ai-float")?.remove();

    const widget = createElement("section", "ai-float");
    widget.setAttribute("aria-label", "Ask the graph");

    const answerPanel = createElement("article", "ai-float-answer");
    answerPanel.setAttribute("aria-live", "polite");
    const answerLabel = createElement("span", "ai-float-answer-label", "graph answer");
    const answerText = createElement("p", "ai-float-answer-text", "Ask anything about this topic.");
    const citations = createElement("div", "citation-row ai-float-citations");
    answerPanel.append(answerLabel, answerText, citations);

    const form = createElement("form", "ai-float-pill");
    form.setAttribute("role", "search");

    const iconButton = createElement("button", "ai-float-icon");
    iconButton.type = "button";
    iconButton.setAttribute("aria-label", "Open graph question input");
    iconButton.innerHTML = `
      <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="20" cy="20" r="16" stroke="currentColor" stroke-opacity="0.25" stroke-width="0.8"/>
        <circle cx="20" cy="20" r="10.5" stroke="currentColor" stroke-opacity="0.2" stroke-width="0.7"/>
        <circle cx="20" cy="20" r="5" stroke="currentColor" stroke-opacity="0.18" stroke-width="0.7"/>
        <line x1="20" y1="4" x2="20" y2="36" stroke="currentColor" stroke-opacity="0.14" stroke-width="0.5"/>
        <line x1="4" y1="20" x2="36" y2="20" stroke="currentColor" stroke-opacity="0.14" stroke-width="0.5"/>
        <g class="radar-sweep">
          <path d="M20 20 L36 20 A16 16 0 0 0 20 4 Z" fill="currentColor" fill-opacity="0.15"/>
          <line x1="20" y1="20" x2="36" y2="20" stroke="currentColor" stroke-opacity="0.9" stroke-width="1.2" stroke-linecap="round"/>
        </g>
        <circle cx="20" cy="20" r="2.4" fill="currentColor"/>
      </svg>
    `;

    const inputWrap = createElement("div", "ai-float-input-wrap");
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = `Ask about ${topic.name}...`;
    input.setAttribute("aria-label", `Ask about ${topic.name}`);
    input.value = getUrlParam("question") || "";
    const submit = createElement("button", "ai-float-submit", "Ask");
    submit.type = "submit";
    inputWrap.append(input, submit);
    form.append(iconButton, inputWrap);
    widget.append(answerPanel, form);
    document.body.append(widget);
    if (input.value) {
      form.classList.add("is-open");
    }

    let isLockedOpen = false;

    function openWidget(lock = false) {
      form.classList.add("is-open");
      if (lock) {
        isLockedOpen = true;
      }
      window.setTimeout(() => input.focus(), 180);
    }

    function closeWidget() {
      form.classList.remove("is-open");
      answerPanel.classList.remove("is-visible");
      isLockedOpen = false;
    }

    iconButton.addEventListener("click", (event) => {
      event.stopPropagation();
      openWidget(true);
    });

    form.addEventListener("mouseenter", () => openWidget(false));

    form.addEventListener("mouseleave", () => {
      if (!isLockedOpen) {
        closeWidget();
      }
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const questionText = input.value.trim();
      if (!questionText) {
        return;
      }

      openWidget();
      answerPanel.classList.add("is-visible");
      answerPanel.classList.remove("has-error");
      answerText.textContent = "Pulling sources from Reddit, news, YouTube, and Wikipedia...";
      clear(citations);
      input.disabled = true;
      submit.disabled = true;

      try {
        const result = await NexusAI.askGroundedQuestion(questionText, topic.sources, {
          onWord: (word) => {
            if (answerText.textContent.startsWith("Pulling sources")) {
              answerText.textContent = "";
            }
            answerText.textContent += word;
          },
        });
        const citedSources = result.citations.map((sourceIndex) => topic.sources[sourceIndex]).filter(Boolean);
        answerText.textContent = result.answer;
        renderCitationChips(citations, citedSources);

        const newQuestion = {
          id: `q-${topic.id}-${Date.now()}`,
          text: questionText,
          askedBy: await getPuterIdentity(),
          answer: result.answer,
          sources: citedSources,
          sourceIndices: result.citations,
          createdAt: new Date().toISOString(),
        };
        await ensureTopicForWrite(topic);
        const savedQuestion = await NexusDB.createQuestion(topic.id, newQuestion);
        setEmptyStateVisibility(postEmpty, false);
        postList.prepend(
          createSavedQuestionPost
            ? createSavedQuestionPost(savedQuestion)
            : createPostItem(savedQuestion, "question")
        );
        input.value = "";
      } catch (error) {
        answerPanel.classList.add("has-error");
        answerText.textContent = isPuterSignInError(error)
          ? "Sign in to Puter to ask questions - your usage runs on your free Puter credits, not the developer's."
          : error.message || "Unable to ask Claude right now.";
      } finally {
        input.disabled = false;
        submit.disabled = false;
        input.focus();
      }
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeWidget();
      }
    });

    document.addEventListener("click", (event) => {
      if (!widget.contains(event.target)) {
        closeWidget();
      }
    }, { capture: true });
  }

  function youtubeThumbnail(source) {
    const url = String(source.url || "");
    const match = url.match(/[?&]v=([^&]+)/) || url.match(/youtu\.be\/([^?]+)/);
    return match ? `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg` : source.imageUrl;
  }

  function makeTopicForumHeadline(topic, seed, index) {
    const options = [
      `The internet is arguing about what ${topic.name} really changes next`,
      `Why ${topic.name} keeps showing up in unrelated conversations`,
      `${topic.name}: the thread that explains the larger pattern`,
      `Everyone is missing this one connection around ${topic.name}`,
    ];
    return options[(hashText(String(seed || "")) + index) % options.length];
  }

  function createTopicSourceCard(source) {
    const card = document.createElement("a");
    const size = source.blockSize || (source.type === "image" ? "large" : "medium");
    card.className = "source-card";
    card.dataset.type = source.type || "source";
    card.dataset.size = size;
    card.href = source.url || "#";
    card.target = "_blank";
    card.rel = "noopener noreferrer";

    const imageUrl = source.type === "youtube" ? youtubeThumbnail(source) : source.imageUrl;
    if (imageUrl) {
      card.classList.add("image-card");
      card.append(createLazyImage(imageUrl, source.title, null, source.type));
      const caption = createElement("p", "image-caption", source.title || getSourceName(source));
      card.append(caption);
      return card;
    }

    card.classList.add("text-card");
    card.dataset.type = source.type || "source";
    const content = createElement("div", "source-card-content");
    content.append(
      createElement("p", "source-type", getSourceName(source)),
      createElement("h3", null, source.title || getHostName(source.url)),
      createElement("p", "source-note", `${sourceTypeNoun(source.type)} / ${getHostName(source.url)}`)
    );
    card.append(content);
    return card;
  }

  function createTopicForumItems(topic) {
    const posts = (topic.posts || []).map((post) => ({ ...post, kind: "post" }));
    const questions = (topic.questions || []).map((question) => ({ ...question, kind: "question" }));
    const sources = (topic.sources || [])
      .filter((source) => ["reddit", "hackernews", "news", "youtube"].includes(source.type))
      .slice(0, 4)
      .map((source, index) => ({
        ...source,
        kind: source.type,
        text: makeTopicForumHeadline(topic, source.title, index),
        answer: source.title,
      }));
    return [...posts, ...questions, ...sources];
  }

  function createTopicForumPost(topic, item, index = 0, type = "post") {
    const post = createElement("article", "forum-post");
    const votes = createElement("div", "vote-stack");
    votes.append(
      createElement("span", "vote-arrow", "up"),
      createElement("strong", null, String(18 + ((hashText(item.id || item.text || item.title || topic.id) + index) % 80))),
      createElement("span", "vote-arrow", "down")
    );

    const body = createElement("div", "post-body");
    const byline = item.postedBy || item.askedBy || getSourceName(item) || "internet";
    body.append(createElement("p", "meta", `${type} / ${byline}`));
    body.append(createElement("h3", "post-title", item.text || item.title || "Untitled thread"));
    if (item.answer) {
      body.append(createElement("p", "post-copy", item.answer));
    }

    const actions = createElement("div", "post-actions");
    if (item.sources?.length) {
      item.sources.slice(0, 3).forEach((source, sourceIndex) => {
        if (!source.url) {
          return;
        }
        const link = document.createElement("a");
        link.className = "citation-link";
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = source.title || `Source ${sourceIndex + 1}`;
        actions.append(link);
      });
    } else if (item.url) {
      const link = document.createElement("a");
      link.className = "citation-link";
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = getHostName(item.url);
      actions.append(link);
    } else {
      actions.append(createElement("span", "post-chip", formatDate(item.createdAt || "today")));
    }
    body.append(actions);
    post.append(votes, body);
    return post;
  }

  function createPostItem(post, type) {
    const item = createElement("article", "post-card");
    const meta = createElement(
      "p",
      "post-meta",
      `${post.postedBy || post.askedBy || "anonymous"} / ${formatDate(post.createdAt || "today")}`
    );

    if (type === "question") {
      const tag = createElement("span", "post-tag", "question");
      meta.append(tag);
    }

    const text = createElement("p", "post-text", post.text);
    item.append(meta, text);

    if (type === "question" && post.answer) {
      item.append(createElement("p", "post-answer", post.answer));
    }

    const reply = createElement("button", "reply-button", "reply");
    reply.type = "button";
    item.append(reply);
    return item;
  }

  function renderTopicNotFound(app, topicId) {
    clear(app);
    const wrap = createElement("section", "topic-not-found");
    const message = createElement("p", null, `Topic not found${topicId ? `: ${topicId}` : ""}. `);
    const link = document.createElement("a");
    link.href = "index.html";
    link.textContent = "Back to opening screen";
    message.append(link);
    wrap.append(message);
    app.append(wrap);
  }

  function createTopicMetric(label, value) {
    const item = createElement("div", "topic-metric");
    item.append(createElement("span", "topic-metric-value", value), createElement("span", "topic-metric-label", label));
    return item;
  }

  function createConnectionLinks(topic, allTopics) {
    const list = createElement("div", "connection-list");
    const byId = new Map((allTopics || []).map((item) => [item.id, item]));
    (topic.connections || []).slice(0, 6).forEach((topicId) => {
      const link = document.createElement("a");
      link.className = "connection-chip";
      link.href = `topic.html?id=${encodeURIComponent(topicId)}`;
      link.textContent = byId.get(topicId)?.name || topicId.replace(/-/g, " ");
      list.append(link);
    });
    return list;
  }

  function createSectionHeader(kickerText, titleText) {
    const header = createElement("div", "section-header");
    header.append(createElement("p", "section-kicker", kickerText), createElement("h2", null, titleText));
    return header;
  }

  async function renderTopicPage(topic, allTopics = []) {
    const app = document.querySelector(".topic-screen");
    clear(app);
    document.title = `${topic.name} / Nexus`;

    const [dbQuestions, dbPosts] = await Promise.all([
      getDbQuestionsForTopic(topic.id),
      getDbPostsForTopic(topic.id),
    ]);
    topic.questions = mergeByKey(
      dbQuestions,
      topic.questions || [],
      (question) => question.id || question.text
    );
    topic.posts = mergeByKey(
      dbPosts,
      topic.posts || [],
      (post) => post.id || post.text
    );

    const topBar = createTopBar();

    const hero = createElement("section", "topic-prototype-hero");
    const heroMain = createElement("section", "hero-main");
    heroMain.append(createElement("h1", "topic-page-title", topic.name));
    hero.append(heroMain);

    const layout = createElement("section", "topic-prototype-layout");
    const forum = createElement("section", "forum-panel");
    const forumHead = createElement("div", "panel-head");
    const forumCopy = createElement("div");
    forumCopy.append(createElement("p", "section-label", "social layer"), createElement("h2", null, "What people are saying"));
    forumHead.append(forumCopy);
    const forumList = createElement("section", "forum-list");
    createTopicForumItems(topic).forEach((item, index) => {
      forumList.append(createTopicForumPost(topic, item, index, item.kind || "post"));
    });
    const postEmpty = createEmptyState("no posts yet - start the discussion");
    setEmptyStateVisibility(postEmpty, createTopicForumItems(topic).length === 0);
    forumList.append(postEmpty);

    const postForm = createElement("form", "post-input");
    const postInput = document.createElement("input");
    postInput.type = "text";
    postInput.placeholder = "Start a thread";
    postInput.setAttribute("aria-label", "Start a thread");
    const postButton = createElement("button", "solid-button", "Post");
    postButton.type = "submit";
    postForm.append(postInput, postButton);

    postForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const postText = postInput.value.trim();
      if (!postText) {
        return;
      }

      postInput.disabled = true;
      postButton.disabled = true;
      try {
        await ensureTopicForWrite(topic);
        const savedPost = await NexusDB.createPost(topic.id, {
          text: postText,
          postedBy: await getPuterIdentity(),
        });
        setEmptyStateVisibility(postEmpty, false);
        forumList.prepend(createTopicForumPost(topic, savedPost, 0, "post"));
        postInput.value = "";
      } catch (error) {
        postInput.value = postText;
        postInput.placeholder = error.message || "Unable to post right now.";
      } finally {
        postInput.disabled = false;
        postButton.disabled = false;
        postInput.focus();
      }
    });

    forum.append(forumHead, forumList, postForm);

    const rail = createElement("aside", "right-rail");
    const sources = createElement("section", "sources-panel");
    const sourceHead = createElement("div", "panel-head");
    const sourceCopy = createElement("div");
    sourceCopy.append(createElement("p", "section-label", "internet evidence"), createElement("h2", null, "Source front page"));
    sourceHead.append(sourceCopy);
    const filters = createElement("div", "filter-row");
    const typeOrder = ["all", "reddit", "youtube", "news", "image", "wikipedia", "hackernews", "nasa"];
    typeOrder
      .filter((type) => type === "all" || (topic.sources || []).some((source) => source.type === type))
      .forEach((type) => {
        const button = createElement("button", type === "all" ? "filter-chip is-active" : "filter-chip", type === "all" ? "All" : sourceTypeLabel(type));
        button.type = "button";
        button.dataset.filter = type;
        filters.append(button);
      });
    const mosaic = createElement("section", "source-mosaic");
    (topic.sources || []).forEach((source) => mosaic.append(createTopicSourceCard(source)));
    filters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button) {
        return;
      }
      filters.querySelectorAll(".filter-chip").forEach((chip) => chip.classList.remove("is-active"));
      button.classList.add("is-active");
      const filter = button.dataset.filter;
      mosaic.querySelectorAll(".source-card").forEach((card) => {
        card.classList.toggle("is-hidden", filter !== "all" && card.dataset.type !== filter);
      });
    });
    sources.append(sourceHead, filters, mosaic);
    rail.append(sources);
    layout.append(forum, rail);

    const connections = createElement("section", "connection-panel");
    connections.append(createElement("p", "section-label", "topic graph"), createElement("h2", null, "The wider conversation"));
    connections.append(createConnectionLinks(topic, allTopics));

    app.append(topBar, hero, layout, connections);
    initSearchBars();
    createFloatingAskWidget(topic, forumList, postEmpty, (question) => createTopicForumPost(topic, { ...question, kind: "question" }, 0, "question"));
    mosaic.querySelectorAll("img").forEach(loadImageNow);
    addFooter(app);
  }

  async function renderTopicScreen() {
    const app = document.querySelector(".topic-screen");
    if (!app) {
      return;
    }

    const topicId = getUrlParam("id");
    if (!topicId) {
      renderTopicNotFound(app, "");
      return;
    }

    try {
      const topics = await getAllTopics();
      const topic = topics.find((item) => item.id === topicId);
      if (!topic) {
        renderTopicNotFound(app, topicId);
        return;
      }
      await renderTopicPage(topic, topics);
    } catch {
      renderTopicNotFound(app, topicId);
    }
  }

  function createTrendingCard(topic, wikiSummary, posterIndex = 0) {
    const youtubeSource = NexusSources.getSourceByType(topic, "youtube");
    if (!youtubeSource) {
      throw new Error(`Topic "${topic.id}" is missing a YouTube source.`);
    }

    const youtubeThumb = NexusSources.getYouTubeThumbnail(youtubeSource);
    if (!youtubeThumb) {
      throw new Error(`Topic "${topic.id}" has an invalid YouTube URL.`);
    }

    const collageImages = buildCollageImages(topic, wikiSummary);
    const heroImage = collageImages[0];
    const storySources = getTopicStorySources(topic, 5);
    const primaryStory = choosePosterHeadlineSource(topic, storySources);
    const topQuestion = (topic.questions || [])[0];
    const topPost = (topic.posts || [])[0];
    const posterHeadlines = createPosterHeadlines(topic, storySources);
    const posterHeadline = posterHeadlines[0];
    const posterDeck = createPosterDeck(topic, primaryStory, topQuestion, topPost);
    const posterTone = getPosterTone(posterIndex);
    const sourceNames = getPosterSourceNames(topic, storySources);
    const connections = (topic.connections || []).slice(0, 3);

    const card = document.createElement("a");
    card.className = `trending-card poster-${posterTone}`;
    card.href = `topic.html?id=${encodeURIComponent(topic.id)}`;
    card.setAttribute("aria-label", `Open ${topic.name}: ${posterHeadline}`);
    card.dataset.topicId = topic.id;
    card.dataset.posterTone = posterTone;

    const hero = createLazyImage(heroImage, `${topic.name} visual`, "hero-layer", "image");
    loadImageNow(hero);

    const toneWash = document.createElement("div");
    toneWash.className = "tone-wash";

    const metaRow = document.createElement("div");
    metaRow.className = "card-meta-row";

    const topicBadge = document.createElement("span");
    topicBadge.className = "topic-badge";
    topicBadge.textContent = topic.name;

    const sourceCount = document.createElement("span");
    sourceCount.className = "source-count";
    sourceCount.textContent = `${topic.sources.length} sources`;

    metaRow.append(topicBadge, sourceCount);

    const kicker = document.createElement("p");
    kicker.className = "topic-kicker";
    kicker.textContent = `${storyCategoryLabel(topic)} / ${sourceNames.slice(0, 2).join(" + ")}`;

    const heading = document.createElement("h2");
    heading.className = "topic-heading";
    posterHeadlines.forEach((headline, index) => {
      const item = document.createElement("span");
      item.className = "topic-headline-item";
      const marker = document.createElement("span");
      marker.className = "topic-headline-marker";
      marker.textContent = String(index + 1).padStart(2, "0");
      const text = document.createElement("span");
      text.className = "topic-headline-text";
      text.textContent = headline;
      item.append(marker, text);
      heading.append(item);
    });

    const storyDeck = document.createElement("p");
    storyDeck.className = "topic-deck";
    storyDeck.textContent = posterDeck;

    const headlineRail = document.createElement("div");
    headlineRail.className = "headline-rail";
    storySources.slice(0, 3).forEach((source, index) => {
      const headline = document.createElement("span");
      headline.className = "source-headline";
      headline.dataset.sourceType = source.type || "source";
      headline.textContent = `${getSourceName(source)} / ${truncate(source.title, index === 0 ? 70 : 58)}`;
      headlineRail.append(headline);
    });

    const scrapClasses = ["scrap-a", "scrap-b", "scrap-c"];
    const usedImages = new Set([heroImage, youtubeThumb]);
    const scrapImages = collageImages.slice(1).filter((sourceUrl) => {
      if (!sourceUrl || usedImages.has(sourceUrl)) {
        return false;
      }
      usedImages.add(sourceUrl);
      return true;
    }).slice(0, scrapClasses.length);
    const scraps = scrapImages.map((sourceUrl, index) => {
      const wrap = document.createElement("figure");
      wrap.className = `scrap ${scrapClasses[index]}`;
      wrap.dataset.fallbackLabel = "IMAGE";
      const image = createLazyImage(sourceUrl, `${topic.name} collage detail ${index + 1}`, null, "image");
      loadImageNow(image);
      wrap.append(image);
      return wrap;
    });

    const ytThumbWrap = document.createElement("figure");
    ytThumbWrap.className = "yt-thumb";
    ytThumbWrap.dataset.fallbackLabel = "YOUTUBE";
    const ytThumb = createLazyImage(youtubeThumb, `${topic.name} YouTube preview`, null, "youtube");
    loadImageNow(ytThumb);
    ytThumbWrap.append(ytThumb);

    const overlayBody = document.createElement("section");
    overlayBody.className = "card-scroll";

    const quote = document.createElement("blockquote");
    quote.className = "wiki-quote";
    quote.textContent = topQuestion?.text
      ? truncate(topQuestion.text, 118)
      : truncate(wikiSummary.quote || posterHeadline, 118);

    const columnText = document.createElement("p");
    columnText.className = "column-note";
    columnText.textContent = topPost?.text
      ? truncate(topPost.text, 112)
      : `Open the topic page for cited answers, source cards, and public posts.`;

    const sourceStrip = document.createElement("p");
    sourceStrip.className = "source-strip";
    sourceStrip.textContent = sourceNames.join(" / ");

    const cardTail = document.createElement("div");
    cardTail.className = "card-tail";

    const wikiLink = document.createElement("span");
    wikiLink.className = "wiki-label";
    wikiLink.textContent = connections.length ? `links ${connections.length}` : "topic";

    const exploreLabel = document.createElement("span");
    exploreLabel.className = "explore-label";
    exploreLabel.textContent = "Open";

    cardTail.append(wikiLink, exploreLabel);
    overlayBody.append(quote, columnText, sourceStrip, cardTail);
    card.append(toneWash, metaRow, kicker, heading, storyDeck, headlineRail, overlayBody, hero, ...scraps, ytThumbWrap);
    attachParallax(card);
    return card;
  }

  function choosePosterHeadlineSource(topic, storySources) {
    return storySources.find((source) => source.type === "news") ||
      storySources.find((source) => source.type === "youtube") ||
      storySources[0] ||
      (topic.sources || []).find((source) => source.title);
  }

  function createPosterHeadline(topic, source) {
    if (!source?.title) {
      return `Why ${topic.name} is moving now`;
    }

    const cleaned = source.title
      .replace(/^inside\s+/i, "")
      .replace(/^how\s+/i, "")
      .replace(/\s*:\s*/g, ": ")
      .replace(/\s+/g, " ")
      .trim();

    return truncate(cleaned, 74);
  }

  function createPosterHeadlines(topic, storySources) {
    const orderedSources = [
      ...storySources.filter((source) => source.type === "news"),
      ...storySources.filter((source) => source.type === "youtube"),
      ...storySources.filter((source) => source.type === "reddit" || source.type === "hackernews"),
      ...storySources.filter((source) => source.type === "wikipedia"),
      ...storySources,
    ];
    const headlines = [];
    const seen = new Set();

    orderedSources.forEach((source) => {
      const headline = createPosterHeadline(topic, source);
      const key = headline.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        headlines.push(headline);
      }
    });

    if (!headlines.length) {
      headlines.push(`Why ${topic.name} is moving now`);
    }
    return headlines.slice(0, 2);
  }

  function createPosterDeck(topic, source, question, post) {
    if (question?.answer) {
      return truncate(question.answer, 112);
    }
    if (post?.text) {
      return truncate(post.text, 112);
    }
    if (source?.title) {
      return `A sourced topic page built from ${getSourceName(source)} and ${Math.max((topic.sources || []).length - 1, 0)} more signals.`;
    }
    return `Open ${topic.name} to inspect the source trail, cited answers, and public discussion.`;
  }

  function getPosterSourceNames(topic, storySources) {
    const names = storySources.length ? storySources.map(getSourceName) : (topic.sources || []).map(getSourceName);
    return [...new Set(names)].slice(0, 4).map((name) => name.toUpperCase());
  }

  function getPosterTone(index) {
    return ["hero", "collage", "conversation", "signal", "map"][index];
  }

  function storyCategoryLabel(topic) {
    const sources = topic.sources || [];
    if (sources.some((source) => source.type === "news")) {
      return "Breaking file";
    }
    if (sources.some((source) => source.type === "reddit")) {
      return "Public pulse";
    }
    if (sources.some((source) => source.type === "youtube")) {
      return "Explainer watch";
    }
    return "Field notes";
  }

  function observeTrendingCards(cards, onVisible) {
    cards.forEach((card, index) => {
      card.style.setProperty("--card-delay", `${index * 95}ms`);
    });
    window.requestAnimationFrame(() => {
      cards.forEach((card) => card.classList.add("is-entering"));
    });
    if (!("IntersectionObserver" in window)) {
      cards.forEach((card) => onVisible(card));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        observer.unobserve(entry.target);
        onVisible(entry.target);
      });
    }, { rootMargin: "200px 0px" });
    cards.forEach((card) => observer.observe(card));
  }

  async function renderOpeningScreen() {
    const app = document.querySelector(".opening-screen");
    if (!app) {
      return;
    }

    const status = document.getElementById("opening-status");
    const grid = document.getElementById("trending-cards");
    if (!grid) {
      return;
    }

    try {
      const [trendingIds, allTopics] = await Promise.all([
        NexusSources.getTrendingTopics(),
        getAllTopics(),
      ]);
      const byId = new Map(allTopics.map((topic) => [topic.id, topic]));
      const topics = trendingIds.map((id) => {
        const topic = byId.get(id);
        if (!topic) {
          throw new Error(`Trending topic "${id}" is missing from Supabase and data/topics-seed.json.`);
        }
        return topic;
      });

      clear(grid);
      const cards = [];
      topics.forEach((topic, index) => {
        try {
          const wikipediaSource = NexusSources.getSourceByType(topic, "wikipedia");
          if (!wikipediaSource) {
            throw new Error(`Topic "${topic.id}" is missing a Wikipedia source.`);
          }
          const card = createTrendingCard(topic, { quote: wikipediaSource.title, imageUrl: null }, index % 5);
          card.dataset.summaryState = "idle";
          card.dataset.wikipediaTitle = wikipediaSource.title;
          cards.push(card);
          grid.append(card);
        } catch (cardError) {
          if (status) {
            status.textContent = `Card render warning for ${topic.id}: ${cardError.message}`;
          }
        }
      });
      if (grid.children.length === 0) {
        throw new Error("No trending cards could be rendered from available data.");
      }
      observeTrendingCards(cards, async (card) => {
        if (card.dataset.summaryState !== "idle") {
          return;
        }
        card.dataset.summaryState = "loading";
        const topic = byId.get(card.dataset.topicId);
        const wikipediaSource = NexusSources.getSourceByType(topic, "wikipedia");
        try {
          const summary = await NexusSources.getWikipediaSummary(wikipediaSource);
          const quote = card.querySelector(".wiki-quote");
          if (quote && summary?.quote) {
            quote.textContent = `"${truncate(summary.quote, 160)}"`;
          }
          card.dataset.summaryState = "loaded";
        } catch {
          card.dataset.summaryState = "error";
        }
      });
    } catch (error) {
      if (status) {
        status.textContent = error.message;
      }
    }
    addFooter(app);
  }

  const svgNamespace = "http://www.w3.org/2000/svg";

  function createSvgElement(tagName, attributes = {}) {
    const element = document.createElementNS(svgNamespace, tagName);
    Object.entries(attributes).forEach(([key, value]) => {
      element.setAttribute(key, value);
    });
    return element;
  }

  function getMapSignature(topics) {
    return topics
      .map((topic) => `${topic.id}:${[...(topic.connections || [])].sort().join(",")}`)
      .sort()
      .join("|");
  }

  function hashString(text) {
    let hash = 0;
    for (let index = 0; index < text.length; index += 1) {
      hash = (hash << 5) - hash + text.charCodeAt(index);
      hash |= 0;
    }
    return Math.abs(hash);
  }

  function buildMapLinks(topics) {
    const topicIds = new Set(topics.map((topic) => topic.id));
    const seen = new Set();
    const links = [];

    topics.forEach((topic) => {
      (topic.connections || []).forEach((targetId) => {
        if (!topicIds.has(targetId)) {
          return;
        }
        const key = [topic.id, targetId].sort().join("::");
        if (seen.has(key)) {
          return;
        }
        seen.add(key);
        links.push({ source: topic.id, target: targetId });
      });
    });

    return links;
  }

  function getStoredMapLayout(topics) {
    const stored = NexusState.get("map:layout", null);
    const signature = getMapSignature(topics);
    if (!stored || stored.signature !== signature || !stored.positions) {
      return null;
    }

    const hasEveryTopic = topics.every((topic) => stored.positions[topic.id]);
    return hasEveryTopic ? stored.positions : null;
  }

  function createInitialMapNodes(topics) {
    const count = Math.max(topics.length, 1);
    const ring = 230 + count * 24;
    return topics.map((topic, index) => {
      const hash = hashString(topic.id);
      const angle = (Math.PI * 2 * index) / count + (hash % 100) / 500;
      const jitter = (hash % 80) - 40;
      return {
        topic,
        id: topic.id,
        x: Math.cos(angle) * (ring + jitter),
        y: Math.sin(angle) * (ring + jitter),
        vx: 0,
        vy: 0,
        radius: 12 + ((topic.connections || []).length * 4),
      };
    });
  }

  function runForceLayout(topics, links) {
    const nodes = createInitialMapNodes(topics);
    const byId = new Map(nodes.map((node) => [node.id, node]));

    for (let iteration = 0; iteration < 420; iteration += 1) {
      for (let a = 0; a < nodes.length; a += 1) {
        for (let b = a + 1; b < nodes.length; b += 1) {
          const left = nodes[a];
          const right = nodes[b];
          const dx = right.x - left.x || 0.01;
          const dy = right.y - left.y || 0.01;
          const distanceSquared = Math.max(dx * dx + dy * dy, 100);
          const distance = Math.sqrt(distanceSquared);
          const force = 7600 / distanceSquared;
          const fx = (dx / distance) * force;
          const fy = (dy / distance) * force;
          left.vx -= fx;
          left.vy -= fy;
          right.vx += fx;
          right.vy += fy;
        }
      }

      links.forEach((link) => {
        const source = byId.get(link.source);
        const target = byId.get(link.target);
        if (!source || !target) {
          return;
        }
        const dx = target.x - source.x;
        const dy = target.y - source.y;
        const distance = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
        const desired = 155 + source.radius + target.radius;
        const force = (distance - desired) * 0.018;
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;
        source.vx += fx;
        source.vy += fy;
        target.vx -= fx;
        target.vy -= fy;
      });

      nodes.forEach((node) => {
        node.vx += -node.x * 0.002;
        node.vy += -node.y * 0.002;
        node.x += node.vx;
        node.y += node.vy;
        node.vx *= 0.72;
        node.vy *= 0.72;
      });
    }

    const positions = {};
    nodes.forEach((node) => {
      positions[node.id] = { x: Math.round(node.x), y: Math.round(node.y) };
    });
    NexusState.set("map:layout", { signature: getMapSignature(topics), positions });
    return positions;
  }

  function getMapBounds(nodes) {
    return nodes.reduce(
      (bounds, node) => ({
        minX: Math.min(bounds.minX, node.x - node.radius - 160),
        minY: Math.min(bounds.minY, node.y - node.radius - 100),
        maxX: Math.max(bounds.maxX, node.x + node.radius + 160),
        maxY: Math.max(bounds.maxY, node.y + node.radius + 100),
      }),
      { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
    );
  }

  function getLatestSourceHeadline(topic) {
    const source = (topic.sources || []).find((item) => item.title);
    return source ? source.title : "No source headline available.";
  }

  function positionPreviewCard(card, mapShell, x, y) {
    const shellRect = mapShell.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const gap = 14;
    let left = x + gap;
    let top = y - cardRect.height / 2;

    if (left + cardRect.width > shellRect.width - 12) {
      left = x - cardRect.width - gap;
    }
    top = Math.max(12, Math.min(shellRect.height - cardRect.height - 12, top));
    card.style.left = `${Math.max(12, left)}px`;
    card.style.top = `${top}px`;
  }

  function renderTopicMap(app, topics) {
    const mapShell = createElement("section", "topic-map-shell");
    const status = createElement("p", "map-status", "Pulling topic connections from local seed data...");
    const preview = createElement("article", "map-preview-card");
    preview.setAttribute("aria-hidden", "true");
    const svg = createSvgElement("svg", { class: "topic-map", role: "img", "aria-label": "Navigable topic map" });
    const defs = createSvgElement("defs");
    const pattern = createSvgElement("pattern", {
      id: "map-grid",
      width: "54",
      height: "54",
      patternUnits: "userSpaceOnUse",
    });
    pattern.append(createSvgElement("circle", { cx: "1.5", cy: "1.5", r: "1.5", class: "map-grid-dot" }));
    defs.append(pattern);
    svg.append(defs);

    const viewport = createSvgElement("g", { class: "map-viewport" });
    const grid = createSvgElement("rect", {
      class: "map-grid",
      x: "-5000",
      y: "-5000",
      width: "10000",
      height: "10000",
      fill: "url(#map-grid)",
    });
    const linkLayer = createSvgElement("g", { class: "map-link-layer" });
    const nodeLayer = createSvgElement("g", { class: "map-node-layer" });
    viewport.append(grid, linkLayer, nodeLayer);
    svg.append(viewport);
    mapShell.append(status, svg, preview);
    app.append(mapShell);

    const links = buildMapLinks(topics);
    const positions = getStoredMapLayout(topics) || runForceLayout(topics, links);
    const nodes = topics.map((topic) => ({
      topic,
      id: topic.id,
      x: positions[topic.id].x,
      y: positions[topic.id].y,
      radius: 12 + ((topic.connections || []).length * 4),
    }));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const nodeElements = new Map();
    const linkElements = [];

    links.forEach((link) => {
      const source = byId.get(link.source);
      const target = byId.get(link.target);
      if (!source || !target) {
        return;
      }
      const line = createSvgElement("line", {
        class: "map-link",
        x1: source.x,
        y1: source.y,
        x2: target.x,
        y2: target.y,
      });
      linkElements.push({ line, source, target });
      linkLayer.append(line);
    });

    function updateMapLinks() {
      linkElements.forEach(({ line, source, target }) => {
        line.setAttribute("x1", source.x);
        line.setAttribute("y1", source.y);
        line.setAttribute("x2", target.x);
        line.setAttribute("y2", target.y);
      });
    }

    function saveMapPositions() {
      const nextPositions = {};
      nodes.forEach((node) => {
        nextPositions[node.id] = { x: Math.round(node.x), y: Math.round(node.y) };
      });
      NexusState.set("map:layout", { signature: getMapSignature(topics), positions: nextPositions });
    }

    nodes.forEach((node) => {
      const nodeIndex = nodes.indexOf(node);
      const group = createSvgElement("g", {
        class: node.radius >= 28 ? "map-node is-large" : "map-node",
        tabindex: "0",
        role: "link",
        "aria-label": `Open topic ${node.topic.name}`,
        transform: `translate(${node.x} ${node.y})`,
      });
      const circle = createSvgElement("circle", { r: node.radius });
      const label = createSvgElement("text", {
        x: node.radius + 10,
        y: "5",
      });
      group.style.setProperty("--node-delay", `${Math.min(nodeIndex * 28, 420)}ms`);
      label.textContent = node.topic.name;
      group.append(circle, label);
      nodeElements.set(node.id, group);
      group.addEventListener("click", () => {
        if (dragState?.moved) {
          return;
        }
        window.location.href = `topic.html?id=${encodeURIComponent(node.id)}`;
      });
      group.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          window.location.href = `topic.html?id=${encodeURIComponent(node.id)}`;
        }
      });
      group.addEventListener("mouseenter", () => {
        preview.innerHTML = "";
        preview.append(
          createElement("h2", null, node.topic.name),
          createElement("p", null, getLatestSourceHeadline(node.topic))
        );
        preview.classList.add("visible");
        preview.setAttribute("aria-hidden", "false");
        positionPreviewCard(preview, mapShell, transform.x + node.x * transform.scale, transform.y + node.y * transform.scale);
      });
      group.addEventListener("mousemove", () => {
        positionPreviewCard(preview, mapShell, transform.x + node.x * transform.scale, transform.y + node.y * transform.scale);
      });
      group.addEventListener("mouseleave", () => {
        if (dragState?.node === node) {
          return;
        }
        preview.classList.remove("visible");
        preview.setAttribute("aria-hidden", "true");
      });
      group.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) {
          return;
        }
        event.stopPropagation();
        dragState = {
          node,
          pointerId: event.pointerId,
          startClientX: event.clientX,
          startClientY: event.clientY,
          startX: node.x,
          startY: node.y,
          moved: false,
        };
        group.setPointerCapture(event.pointerId);
        group.classList.add("is-dragging");
        mapShell.classList.add("is-dragging-node");
        preview.classList.remove("visible");
        preview.setAttribute("aria-hidden", "true");
      });
      nodeLayer.append(group);
    });
    mapShell.classList.add("is-settling");
    window.setTimeout(() => mapShell.classList.remove("is-settling"), 1200);

    const bounds = getMapBounds(nodes);
    const transform = {
      x: mapShell.clientWidth / 2 - ((bounds.minX + bounds.maxX) / 2),
      y: mapShell.clientHeight / 2 - ((bounds.minY + bounds.maxY) / 2),
      scale: 1,
    };
    let isPanning = false;
    let panStart = null;
    let dragState = null;
    const activePointers = new Map();
    let pinchStart = null;

    function applyTransform() {
      viewport.setAttribute("transform", `translate(${transform.x} ${transform.y}) scale(${transform.scale})`);
    }

    function resizeSvg() {
      const rect = mapShell.getBoundingClientRect();
      svg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
    }

    resizeSvg();
    applyTransform();
    status.textContent = `${topics.length} topics / ${links.length} connections.`;
    window.addEventListener("resize", resizeSvg);

    function getPointerDistance(points) {
      const [first, second] = points;
      return Math.hypot(second.x - first.x, second.y - first.y);
    }

    function getPointerCenter(points) {
      const [first, second] = points;
      return {
        x: (first.x + second.x) / 2,
        y: (first.y + second.y) / 2,
      };
    }

    function updateActivePointer(event) {
      activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    svg.addEventListener("pointerdown", (event) => {
      updateActivePointer(event);
      if (activePointers.size === 2) {
        const rect = svg.getBoundingClientRect();
        const points = [...activePointers.values()].map((point) => ({
          x: point.x - rect.left,
          y: point.y - rect.top,
        }));
        const center = getPointerCenter(points);
        pinchStart = {
          distance: Math.max(getPointerDistance(points), 1),
          scale: transform.scale,
          center,
          worldX: (center.x - transform.x) / transform.scale,
          worldY: (center.y - transform.y) / transform.scale,
        };
        isPanning = false;
        panStart = null;
        mapShell.classList.add("is-panning");
        return;
      }
      if (event.target.closest(".map-node")) {
        return;
      }
      isPanning = true;
      panStart = { x: event.clientX, y: event.clientY, tx: transform.x, ty: transform.y };
      svg.setPointerCapture(event.pointerId);
      mapShell.classList.add("is-panning");
    });

    svg.addEventListener("pointermove", (event) => {
      if (activePointers.has(event.pointerId)) {
        updateActivePointer(event);
      }
      if (pinchStart && activePointers.size >= 2) {
        const rect = svg.getBoundingClientRect();
        const points = [...activePointers.values()].slice(0, 2).map((point) => ({
          x: point.x - rect.left,
          y: point.y - rect.top,
        }));
        const distance = Math.max(getPointerDistance(points), 1);
        const center = getPointerCenter(points);
        const nextScale = Math.max(0.35, Math.min(3.2, pinchStart.scale * (distance / pinchStart.distance)));
        transform.x = center.x - pinchStart.worldX * nextScale;
        transform.y = center.y - pinchStart.worldY * nextScale;
        transform.scale = nextScale;
        applyTransform();
        return;
      }
      if (dragState && event.pointerId === dragState.pointerId) {
        const dx = (event.clientX - dragState.startClientX) / transform.scale;
        const dy = (event.clientY - dragState.startClientY) / transform.scale;
        dragState.node.x = dragState.startX + dx;
        dragState.node.y = dragState.startY + dy;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          dragState.moved = true;
        }
        nodeElements.get(dragState.node.id).setAttribute("transform", `translate(${dragState.node.x} ${dragState.node.y})`);
        updateMapLinks();
        return;
      }
      if (!isPanning || !panStart) {
        return;
      }
      transform.x = panStart.tx + event.clientX - panStart.x;
      transform.y = panStart.ty + event.clientY - panStart.y;
      applyTransform();
    });

    svg.addEventListener("pointerup", (event) => {
      activePointers.delete(event.pointerId);
      if (pinchStart) {
        pinchStart = null;
        mapShell.classList.remove("is-panning");
        if (activePointers.size === 1) {
          const [point] = activePointers.values();
          panStart = { x: point.x, y: point.y, tx: transform.x, ty: transform.y };
        }
      }
      if (dragState && event.pointerId === dragState.pointerId) {
        const draggedElement = nodeElements.get(dragState.node.id);
        draggedElement.classList.remove("is-dragging");
        if (draggedElement.hasPointerCapture(event.pointerId)) {
          draggedElement.releasePointerCapture(event.pointerId);
        }
        if (dragState.moved) {
          saveMapPositions();
          window.setTimeout(() => {
            dragState = null;
            mapShell.classList.remove("is-dragging-node");
          }, 0);
        } else {
          dragState = null;
          mapShell.classList.remove("is-dragging-node");
        }
        return;
      }
      isPanning = false;
      panStart = null;
      mapShell.classList.remove("is-panning");
      if (svg.hasPointerCapture(event.pointerId)) {
        svg.releasePointerCapture(event.pointerId);
      }
    });

    svg.addEventListener("pointercancel", (event) => {
      activePointers.delete(event.pointerId);
      pinchStart = null;
      if (dragState && event.pointerId === dragState.pointerId) {
        const draggedElement = nodeElements.get(dragState.node.id);
        draggedElement.classList.remove("is-dragging");
        if (draggedElement.hasPointerCapture(event.pointerId)) {
          draggedElement.releasePointerCapture(event.pointerId);
        }
        dragState = null;
        mapShell.classList.remove("is-dragging-node");
      }
      isPanning = false;
      panStart = null;
      mapShell.classList.remove("is-panning");
    });

    svg.addEventListener("wheel", (event) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const worldX = (cursorX - transform.x) / transform.scale;
      const worldY = (cursorY - transform.y) / transform.scale;
      const zoomFactor = event.deltaY < 0 ? 1.12 : 0.88;
      const nextScale = Math.max(0.35, Math.min(3.2, transform.scale * zoomFactor));
      transform.x = cursorX - worldX * nextScale;
      transform.y = cursorY - worldY * nextScale;
      transform.scale = nextScale;
      applyTransform();
    }, { passive: false });
  }

  async function renderMapScreen() {
    const app = document.querySelector(".map-screen");
    if (!app) {
      return;
    }

    clear(app);
    app.append(createTopBar("map"));
    try {
      const topics = await getAllTopics();
      renderTopicMap(app, topics);
    } catch (error) {
      app.append(createElement("p", "map-load-error", error.message || "Unable to load topic map."));
    }
    addFooter(app);
    initSearchBars();
  }

  document.addEventListener("DOMContentLoaded", () => {
    renderOpeningScreen();
    renderTopicScreen();
    renderMapScreen();
    initSearchBars();
  });

  return { clear, createTrendingCard, renderOpeningScreen, renderTopicScreen, renderMapScreen };
})();
