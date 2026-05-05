const NexusState = (() => {
  const prefix = "nexus:";

  function get(key, fallback = null) {
    const rawValue = localStorage.getItem(`${prefix}${key}`);
    if (rawValue === null) {
      return fallback;
    }

    try {
      return JSON.parse(rawValue);
    } catch {
      return fallback;
    }
  }

  function set(key, value) {
    localStorage.setItem(`${prefix}${key}`, JSON.stringify(value));
  }

  function remove(key) {
    localStorage.removeItem(`${prefix}${key}`);
  }

  return { get, set, remove };
})();
