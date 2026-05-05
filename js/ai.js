const NexusAI = (() => {
  const citationPrefix = "CITATIONS:";
  const groundedSystemPrompt =
    "You are a research assistant. Answer the user's question using ONLY the following sources. If the sources don't contain the answer, say so. End your answer with a JSON line: CITATIONS:[indices of sources you used].";
  const resolveQuerySystemPrompt =
    "Convert the user's query into a short reusable topic, not a one-off question. Use a concrete 1-4 word noun phrase like \"Ice Cream\", \"Solar Panels\", or \"Semiconductors\". Do not include question words, verbs like make/best/why/how, dates unless essential, or full headline phrasing. If the simplified topic matches an existing topic by meaning, return that topic ID. Existing topics: [list]. Return only JSON: {matched: bool, topicId: string|null, suggestedNewTopic: {id, name} | null, treatAsQuestion: bool}. treatAsQuestion is true when the original query asks a question that should be prefilled on the topic page.";
  const metadataSystemPrompt =
    "You create topic metadata for Nexus. Return only JSON: {id: string, name: string, connectionIds: string[], description: string}. The id must be a clean lowercase kebab-case slug. The name must be a clean human-readable topic name. Pick 3-5 connectionIds from the provided existing topics that are most related to the query and sources. The description must be one concise line, no more than 140 characters.";

  async function chat(messages, options = {}) {
    if (!window.puter?.ai?.chat) {
      throw new Error("Puter AI is not available.");
    }

    return puter.ai.chat(messages, options);
  }

  function getSourceContext(source) {
    return (
      source.snippet ||
      source.description ||
      source.summary ||
      source.lede ||
      source.excerpt ||
      source.quote ||
      source.topComment ||
      source.url ||
      "No snippet or description provided."
    );
  }

  function formatSource(source, index) {
    const title = source.title || `Untitled source ${index}`;
    return `Source [${index}]: ${title} — ${getSourceContext(source)}`;
  }

  function buildGroundedMessages(question, sources) {
    const sourceList = sources.map(formatSource).join("\n");
    return [
      { role: "system", content: groundedSystemPrompt },
      { role: "user", content: `${sourceList}\n\nQuestion: ${question}` },
    ];
  }

  function slugifyTopicId(value) {
    return value
      .toLowerCase()
      .trim()
      .replace(/['"]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || `topic-${Date.now()}`;
  }

  function titleCaseTopicName(value) {
    return value
      .trim()
      .replace(/\s+/g, " ")
      .replace(/\b[a-z]/g, (char) => char.toUpperCase());
  }

  function simplifyTopicName(value) {
    const stopWords = new Set([
      "a",
      "an",
      "and",
      "are",
      "best",
      "can",
      "do",
      "does",
      "for",
      "get",
      "how",
      "i",
      "in",
      "is",
      "make",
      "making",
      "my",
      "of",
      "on",
      "should",
      "the",
      "to",
      "what",
      "when",
      "where",
      "which",
      "who",
      "why",
      "with",
      "you",
    ]);
    const cleaned = value
      .toLowerCase()
      .replace(/['"]/g, "")
      .replace(/[^a-z0-9\s-]+/g, " ")
      .split(/\s+/)
      .filter((word) => word && !stopWords.has(word))
      .slice(0, 4)
      .join(" ");

    return titleCaseTopicName(cleaned || value);
  }

  function extractJsonObject(text) {
    const startIndex = text.indexOf("{");
    const endIndex = text.lastIndexOf("}");
    if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) {
      throw new Error("Claude did not return valid query JSON.");
    }
    return JSON.parse(text.slice(startIndex, endIndex + 1));
  }

  function getResponseText(response) {
    if (typeof response === "string") {
      return response;
    }
    if (response?.text) {
      return response.text;
    }
    if (typeof response?.message?.content === "string") {
      return response.message.content;
    }
    if (Array.isArray(response?.message?.content)) {
      return response.message.content.map((part) => part.text || "").join("");
    }
    return String(response || "");
  }

  function normalizeTopicCatalog(topicCatalog) {
    return topicCatalog.map((topic) => {
      if (typeof topic === "string") {
        return { id: topic, name: titleCaseTopicName(topic.replace(/-/g, " ")) };
      }
      return {
        id: topic.id,
        name: topic.name || titleCaseTopicName(topic.id.replace(/-/g, " ")),
      };
    }).filter((topic) => topic.id);
  }

  function normalizeSourceForMetadata(source, index) {
    return {
      index,
      type: source.type,
      title: source.title || source.sourceTitle || source.source || "",
      url: source.url || source.sourceUrl || source.pageUrl || "",
      context: getSourceContext(source).slice(0, 260),
    };
  }

  function findCanonicalTopic(topicCatalog, topicId, topicName) {
    const suggestedId = slugifyTopicId(topicId || topicName || "");
    const simplifiedSuggestedId = slugifyTopicId(simplifyTopicName(topicName || topicId || ""));
    return topicCatalog.find((topic) => (
      topic.id === topicId ||
      topic.id === suggestedId ||
      topic.id === simplifiedSuggestedId ||
      slugifyTopicId(topic.name) === suggestedId ||
      slugifyTopicId(topic.name) === simplifiedSuggestedId
    )) || null;
  }

  function normalizeResolvedQuery(rawResult, queryText, topicCatalogInput) {
    const topicCatalog = normalizeTopicCatalog(topicCatalogInput);
    const rawSuggestedName = rawResult.suggestedNewTopic?.name || rawResult.topicId || queryText;
    const suggestedName = simplifyTopicName(rawSuggestedName);
    const suggestedId = slugifyTopicId(suggestedName);
    const matchedTopic = findCanonicalTopic(
      topicCatalog,
      rawResult.topicId,
      rawResult.suggestedNewTopic?.name || suggestedName
    );

    return {
      matched: Boolean((rawResult.matched || matchedTopic) && matchedTopic),
      topicId: matchedTopic?.id || null,
      suggestedNewTopic: matchedTopic
        ? null
        : {
            id: suggestedId,
            name: suggestedName,
          },
      treatAsQuestion: Boolean(rawResult.treatAsQuestion),
    };
  }

  function extractCitations(text, sourceCount) {
    const citationMatch = text.match(/(?:^|\n)\s*CITATIONS:\s*(\[[^\]]*\])/i);
    if (!citationMatch) {
      return { answer: text.trim(), citations: [] };
    }

    let citations = [];
    try {
      const parsed = JSON.parse(citationMatch[1]);
      if (Array.isArray(parsed)) {
        citations = parsed
          .map((value) => Number(value))
          .filter((value, index, values) => (
            Number.isInteger(value) &&
            value >= 0 &&
            value < sourceCount &&
            values.indexOf(value) === index
          ));
      }
    } catch {
      citations = [];
    }

    return {
      answer: text.replace(citationMatch[0], "").trim(),
      citations,
    };
  }

  function emitStreamWord(word, text) {
    window.dispatchEvent(
      new CustomEvent("nexus:ai-word", {
        detail: { word, text },
      })
    );
  }

  function streamWordsFromBuffer(buffer, onWord) {
    const words = buffer.match(/\S+\s*/g) || [];
    words.forEach((word) => {
      onWord(word);
    });
  }

  function isPotentialCitationLine(line) {
    const normalizedLine = line.trimStart().toUpperCase();
    return citationPrefix.startsWith(normalizedLine) || normalizedLine.startsWith(citationPrefix);
  }

  function getStreamableAnswerText(text) {
    const citationMatch = text.match(/(?:^|\n)\s*CITATIONS:/i);
    if (citationMatch) {
      return text.slice(0, citationMatch.index);
    }

    const lastNewlineIndex = text.lastIndexOf("\n");
    if (lastNewlineIndex === -1) {
      return isPotentialCitationLine(text) ? "" : text;
    }

    const lastLine = text.slice(lastNewlineIndex + 1);
    return isPotentialCitationLine(lastLine) ? text.slice(0, lastNewlineIndex) : text;
  }

  async function askGroundedQuestion(question, sources, options = {}) {
    if (!question || !question.trim()) {
      throw new Error("Question is required.");
    }
    if (!Array.isArray(sources) || sources.length === 0) {
      throw new Error("At least one source is required.");
    }

    const response = await chat(buildGroundedMessages(question.trim(), sources), {
      model: "claude-sonnet-4-5",
      stream: true,
    });

    let rawText = "";
    let pendingWordBuffer = "";
    let streamedAnswerLength = 0;

    for await (const part of response) {
      const chunk = part?.text || "";
      if (!chunk) {
        continue;
      }

      rawText += chunk;
      const streamableAnswerText = getStreamableAnswerText(rawText);
      const streamableChunk = streamableAnswerText.slice(streamedAnswerLength);
      if (!streamableChunk) {
        continue;
      }

      streamedAnswerLength = streamableAnswerText.length;
      pendingWordBuffer += streamableChunk;

      const lastWhitespaceIndex = Math.max(
        pendingWordBuffer.lastIndexOf(" "),
        pendingWordBuffer.lastIndexOf("\n"),
        pendingWordBuffer.lastIndexOf("\t")
      );
      if (lastWhitespaceIndex === -1) {
        continue;
      }

      const readyText = pendingWordBuffer.slice(0, lastWhitespaceIndex + 1);
      pendingWordBuffer = pendingWordBuffer.slice(lastWhitespaceIndex + 1);
      streamWordsFromBuffer(readyText, (word) => {
        options.onWord?.(word, rawText);
        emitStreamWord(word, rawText);
      });
    }

    if (pendingWordBuffer) {
      streamWordsFromBuffer(pendingWordBuffer, (word) => {
        options.onWord?.(word, rawText);
        emitStreamWord(word, rawText);
      });
    }

    const result = extractCitations(rawText, sources.length);
    window.dispatchEvent(new CustomEvent("nexus:ai-answer", { detail: result }));
    return result;
  }

  async function resolveQuery(queryText, topicCatalogInput) {
    if (!queryText || !queryText.trim()) {
      throw new Error("Search query is required.");
    }
    if (!Array.isArray(topicCatalogInput)) {
      throw new Error("Topic list is required.");
    }

    const topicCatalog = normalizeTopicCatalog(topicCatalogInput);
    const response = await chat(
      [
        { role: "system", content: resolveQuerySystemPrompt.replace("[list]", JSON.stringify(topicCatalog)) },
        { role: "user", content: queryText.trim() },
      ],
      {
        model: "claude-sonnet-4-5",
      }
    );
    const rawText = getResponseText(response);
    return normalizeResolvedQuery(extractJsonObject(rawText), queryText, topicCatalog);
  }

  function normalizeTopicMetadata(rawResult, queryText, sources, topicCatalogInput) {
    const topicCatalog = normalizeTopicCatalog(topicCatalogInput);
    const connectionIds = Array.isArray(rawResult.connectionIds)
      ? rawResult.connectionIds
          .filter((id, index, values) => (
            topicCatalog.some((topic) => topic.id === id) &&
            values.indexOf(id) === index
          ))
          .slice(0, 5)
      : [];

    const fallbackName = simplifyTopicName(queryText);
    const name = titleCaseTopicName(String(rawResult.name || fallbackName));
    return {
      id: slugifyTopicId(rawResult.id || name),
      name,
      connections: connectionIds,
      description: String(rawResult.description || "").replace(/\s+/g, " ").trim().slice(0, 180),
      sources,
      questions: [],
      posts: [],
      nodeSize: connectionIds.length,
    };
  }

  async function buildTopicMetadata(queryText, sources, topicCatalogInput = []) {
    if (!queryText || !queryText.trim()) {
      throw new Error("Topic query is required.");
    }
    if (!Array.isArray(sources) || sources.length === 0) {
      throw new Error("Sources are required to build topic metadata.");
    }

    const topicCatalog = normalizeTopicCatalog(topicCatalogInput);
    const sourceSummary = sources.slice(0, 24).map(normalizeSourceForMetadata);
    const response = await chat(
      [
        { role: "system", content: metadataSystemPrompt },
        {
          role: "user",
          content: JSON.stringify({
            query: queryText.trim(),
            existingTopics: topicCatalog,
            sources: sourceSummary,
          }),
        },
      ],
      {
        model: "claude-sonnet-4-5",
      }
    );
    const rawText = getResponseText(response);
    return normalizeTopicMetadata(extractJsonObject(rawText), queryText, sources, topicCatalog);
  }

  return {
    chat,
    askGroundedQuestion,
    buildGroundedMessages,
    resolveQuery,
    buildTopicMetadata,
  };
})();

window.askGroundedQuestion = NexusAI.askGroundedQuestion;
window.resolveQuery = NexusAI.resolveQuery;
window.buildTopicMetadata = NexusAI.buildTopicMetadata;
