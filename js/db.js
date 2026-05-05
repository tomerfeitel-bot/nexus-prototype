const NexusDB = (() => {
  const config = window.NEXUS_CONFIG?.supabase || {};
  const client = window.supabase && config.url && config.anonKey
    ? window.supabase.createClient(config.url, config.anonKey)
    : null;

  function requireClient() {
    if (!client) {
      throw new Error("Supabase is not configured. Add url and anonKey to js/config.js.");
    }
    return client;
  }

  function normalizeTopic(row) {
    const connections = Array.isArray(row.connections) ? row.connections : [];
    return {
      id: row.id,
      name: row.name,
      description: row.description || "",
      sources: Array.isArray(row.sources) ? row.sources : [],
      questions: [],
      posts: [],
      connections,
      nodeSize: connections.length,
      createdAt: row.created_at,
      createdBy: row.created_by,
    };
  }

  function normalizeQuestion(row) {
    return {
      id: row.id,
      text: row.question_text,
      askedBy: row.asked_by || "anon",
      answer: row.answer_text || "",
      sources: Array.isArray(row.citations) ? row.citations : [],
      createdAt: row.created_at,
    };
  }

  function normalizePost(row) {
    return {
      id: row.id,
      text: row.post_text,
      postedBy: row.posted_by || "anon",
      createdAt: row.created_at,
    };
  }

  function topicPayload(topic) {
    return {
      id: topic.id,
      name: topic.name,
      description: topic.description || "",
      connections: topic.connections || [],
      sources: topic.sources || [],
      created_by: topic.createdBy || topic.created_by || "anon",
    };
  }

  function isMissingSourcesColumn(error) {
    const message = String(error?.message || error?.details || "");
    return message.includes("'sources' column") || message.includes("sources column");
  }

  async function getTopics() {
    const { data, error } = await requireClient()
      .from("topics")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      throw error;
    }
    return (data || []).map(normalizeTopic);
  }

  async function getTopic(id) {
    const { data, error } = await requireClient()
      .from("topics")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      throw error;
    }
    return data ? normalizeTopic(data) : null;
  }

  async function createTopic(topic) {
    const payload = topicPayload(topic);
    let sourcesPersisted = true;
    let { data, error } = await requireClient()
      .from("topics")
      .upsert(payload, { onConflict: "id" })
      .select()
      .single();

    if (error && isMissingSourcesColumn(error)) {
      sourcesPersisted = false;
      const { sources, ...payloadWithoutSources } = payload;
      const retry = await requireClient()
        .from("topics")
        .upsert(payloadWithoutSources, { onConflict: "id" })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw error;
    }
    const normalizedTopic = normalizeTopic(data);
    if (!normalizedTopic.sources.length && Array.isArray(topic.sources)) {
      normalizedTopic.sources = topic.sources;
    }
    normalizedTopic.sourcesPersisted = sourcesPersisted;
    return normalizedTopic;
  }

  async function getQuestionsForTopic(topicId) {
    const { data, error } = await requireClient()
      .from("questions")
      .select("*")
      .eq("topic_id", topicId)
      .order("created_at", { ascending: false });
    if (error) {
      throw error;
    }
    return (data || []).map(normalizeQuestion);
  }

  async function createQuestion(topicId, question) {
    const { data, error } = await requireClient()
      .from("questions")
      .insert({
        topic_id: topicId,
        question_text: question.text,
        answer_text: question.answer || "",
        citations: question.sources || [],
        asked_by: question.askedBy || "anon",
      })
      .select()
      .single();
    if (error) {
      throw error;
    }
    return normalizeQuestion(data);
  }

  async function getPostsForTopic(topicId) {
    const { data, error } = await requireClient()
      .from("posts")
      .select("*")
      .eq("topic_id", topicId)
      .order("created_at", { ascending: false });
    if (error) {
      throw error;
    }
    return (data || []).map(normalizePost);
  }

  async function createPost(topicId, post) {
    const { data, error } = await requireClient()
      .from("posts")
      .insert({
        topic_id: topicId,
        post_text: post.text,
        posted_by: post.postedBy || "anon",
      })
      .select()
      .single();
    if (error) {
      throw error;
    }
    return normalizePost(data);
  }

  return {
    getTopics,
    getTopic,
    createTopic,
    getQuestionsForTopic,
    createQuestion,
    getPostsForTopic,
    createPost,
  };
})();
