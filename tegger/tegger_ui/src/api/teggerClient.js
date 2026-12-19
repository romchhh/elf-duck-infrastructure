const API_URL = "";

function errorMessageFromDetail(detail, fallback) {
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item.msg === "string") return item.msg;
        return "";
      })
      .filter(Boolean);
    if (parts.length) return parts.join("; ");
  }
  if (detail && typeof detail === "object" && typeof detail.msg === "string") {
    return detail.msg;
  }
  return fallback;
}

async function request(path, options = {}) {
  const { timeoutMs = 55000, signal, ...fetchOptions } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...fetchOptions,
      credentials: "include",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(fetchOptions.body ? { "Content-Type": "application/json" } : {}),
        ...fetchOptions.headers,
      },
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("Сервер не ответил вовремя. Обнови страницу и проверь, сохранился ли аккаунт.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let message = `Ошибка сервера: ${response.status}`;

    try {
      const data = await response.json();
      message = errorMessageFromDetail(data.detail, message);
    } catch {
      // Ответ не содержит JSON
    }

    const error = new Error(message);
    error.status = response.status;

    throw error;
  }

  return response.json();
}

async function uploadFile(path, file) {
  const body = new FormData();

  body.append("file", file);

  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    credentials: "include",
    body,
  });

  if (!response.ok) {
    let message = `Ошибка сервера: ${response.status}`;

    try {
      const data = await response.json();

      message = data.detail || message;
    } catch {
      // Ответ не содержит JSON
    }

    throw new Error(message);
  }

  return response.json();
}

export const teggerClient = {
  worker: {
    status: () => request("/api/campaign-worker/status"),
    start: (id, consentConfirmed) => request(`/api/campaign-worker/start/${encodeURIComponent(id)}`, {method:"POST", body:JSON.stringify({consentConfirmed})}),
    stop: (id) => request(`/api/campaign-worker/stop/${encodeURIComponent(id)}`, {method:"POST"}),
  },
  parser: {
    accounts: () => request("/api/parser/accounts"),
    run: (config) => request("/api/parser/run", { method: "POST", body: JSON.stringify(config) }),
  },

  mailings: {
    accounts: () => request("/api/mailings/accounts"),
    list: () => request("/api/mailings"),
    get: (id) => request(`/api/mailings/${encodeURIComponent(id)}`),
    start: (id) => request(`/api/mailings/${encodeURIComponent(id)}/start`, { method: "POST" }),
    stop: (id) => request(`/api/mailings/${encodeURIComponent(id)}/stop`, { method: "POST" }),
    languagePreview: async (targets, senderIds) => {
      const body = new FormData();
      body.append("usernames", targets || "");
      body.append("senderIds", senderIds || "");
      const response = await fetch(`${API_URL}/api/mailings/language-preview`, {
        method: "POST",
        credentials: "include",
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(errorMessageFromDetail(data.detail, `HTTP ${response.status}`));
      }
      return data;
    },
    create: async ({
      senderIds,
      targets,
      captionRu,
      captionPl,
      buttonUrl,
      buttonTextRu,
      buttonTextPl,
      file,
      filePl,
    }) => {
      const body = new FormData();
      body.append("senderIds", (senderIds || []).join(","));
      body.append("targets", targets || "");
      body.append("captionRu", captionRu || "");
      body.append("captionPl", captionPl || "");
      body.append("buttonUrl", buttonUrl || "");
      body.append("buttonTextRu", buttonTextRu || "");
      body.append("buttonTextPl", buttonTextPl || "");
      if (file) body.append("file", file);
      if (filePl) body.append("filePl", filePl);
      const response = await fetch(`${API_URL}/api/mailings`, {
        method: "POST",
        credentials: "include",
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(errorMessageFromDetail(data.detail, `HTTP ${response.status}`));
      }
      return data;
    },
  },

  teggers: {
    accounts: () => request("/api/teggers/accounts"),
    list: () => request("/api/teggers"),
    get: (id) => request(`/api/teggers/${encodeURIComponent(id)}`),
    start: (id) =>
      request(`/api/teggers/${encodeURIComponent(id)}/start`, { method: "POST" }),
    stop: (id) =>
      request(`/api/teggers/${encodeURIComponent(id)}/stop`, { method: "POST" }),
    languagePreview: async (usernames) => {
      const body = new FormData();
      body.append("usernames", usernames || "");
      const response = await fetch(`${API_URL}/api/teggers/language-preview`, {
        method: "POST",
        credentials: "include",
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          errorMessageFromDetail(data.detail, `HTTP ${response.status}`)
        );
      }
      return data;
    },
    create: async ({
      senderId,
      usernames,
      captionRu,
      captionPl,
      buttonUrl,
      buttonTextRu,
      buttonTextPl,
      buttonColor,
      file,
      filePl,
    }) => {
      const body = new FormData();
      body.append("senderId", senderId || "");
      body.append("usernames", usernames || "");
      body.append("captionRu", captionRu || "");
      body.append("captionPl", captionPl || "");
      body.append("caption", captionRu || "");
      body.append("buttonUrl", buttonUrl || "");
      body.append("buttonTextRu", buttonTextRu || "");
      body.append("buttonTextPl", buttonTextPl || "");
      body.append("buttonText", buttonTextRu || "");
      body.append("buttonColor", buttonColor || "#2AABEE");
      body.append("defaultLanguage", "ru");
      if (file) body.append("file", file);
      if (filePl) body.append("filePl", filePl);
      const response = await fetch(`${API_URL}/api/teggers`, {
        method: "POST",
        credentials: "include",
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          errorMessageFromDetail(data.detail, `HTTP ${response.status}`)
        );
      }
      return data;
    },
    duplicate: (id, usernames) =>
      request(`/api/teggers/${encodeURIComponent(id)}/duplicate`, {
        method: "POST",
        body: JSON.stringify({ usernames: usernames || "" }),
      }),
  },
  health: () => request("/api/health"),

  auth: {
    login: (username, password) =>
      request("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      }),

    me: () => request("/api/auth/me"),

    logout: () =>
      request("/api/auth/logout", {
        method: "POST",
      }),
  },

  dashboard: () => request("/api/dashboard"),
  logs: {
    list: ({ level = "ALL", sender = "all", search = "" } = {}) =>
      request(`/api/logs?${new URLSearchParams({ level, sender, search }).toString()}`),
  },

    accounts: {
        addImport: async ({ sender, proxy, storyTemplate, file, apiId, apiHash, sessionString }) => {
          const body = new FormData();
          body.append("sender", sender);
          body.append("proxy", proxy || "");
          body.append("storyTemplate", storyTemplate || "");
          body.append("apiId", apiId || "");
          body.append("apiHash", apiHash || "");
          body.append("sessionString", sessionString || "");
          if (file) body.append("file", file);
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 35000);
          let response;
          try {
            response = await fetch(`${API_URL}/api/accounts/add/import`, {
              method: "POST", credentials: "include", body, signal: controller.signal,
            });
          } catch (err) {
            if (err?.name === "AbortError") {
              throw new Error("Сервер не ответил вовремя. Обнови страницу и проверь, сохранился ли аккаунт.");
            }
            throw err;
          } finally {
            clearTimeout(timer);
          }
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(
              errorMessageFromDetail(data.detail, `HTTP ${response.status}`)
            );
          }
          return data;
        },
        phoneStart: (data) => request("/api/accounts/add/phone/start", { method: "POST", body: JSON.stringify(data), timeoutMs: 35000 }),
        phoneCode: (data) => request("/api/accounts/add/phone/code", { method: "POST", body: JSON.stringify(data), timeoutMs: 35000 }),
        phoneResend: (data) => request("/api/accounts/add/phone/resend", { method: "POST", body: JSON.stringify(data), timeoutMs: 35000 }),
        phonePassword: (data) => request("/api/accounts/add/phone/password", { method: "POST", body: JSON.stringify(data), timeoutMs: 35000 }),
        sync: () => request("/api/accounts/sync", { method: "POST", timeoutMs: 90000 }),
        applyElfduckProfile: () => request("/api/accounts/elfduck-profile", { method: "POST", timeoutMs: 15000 }),

        getChannel: (sender) =>
        request(`/api/accounts/${encodeURIComponent(sender)}/channel`),

        createChannel: (sender) =>
        request(`/api/accounts/${encodeURIComponent(sender)}/channel/create`, {
            method: "POST",
        }),

        logout: (sender, confirmation) =>
        request(`/api/accounts/${encodeURIComponent(sender)}/telegram/logout`, {
            method: "POST",
            body: JSON.stringify({ confirmation }),
        }),

        pinChannel: (sender) =>
        request(`/api/accounts/${encodeURIComponent(sender)}/channel/pin`, {
            method: "POST",
        }),

        uploadChannelAsset: async (sender, kind, file) => {
        const formData = new FormData();
        formData.append("file", file);

        const response = await fetch(
            `${API_URL}/api/accounts/${encodeURIComponent(sender)}/channel/assets/${encodeURIComponent(kind)}`,
            {
            method: "POST",
            credentials: "include",
            body: formData,
            }
        );

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.detail || `HTTP ${response.status}`);
        }

        return data;
        },

    list: () => request("/api/accounts"),

    get: (sender) =>

        request(`/api/accounts/${encodeURIComponent(sender)}`),

    getAppearance: (sender) =>

        request(

        `/api/accounts/${encodeURIComponent(sender)}/appearance`

        ),

    getTelegramStatus: (sender) =>
        request(`/api/accounts/${encodeURIComponent(sender)}/telegram/status`),

    uploadAvatar: (sender, file) =>
        uploadFile(
            `/api/accounts/${encodeURIComponent(sender)}/avatar`,
            file
        ),

     getAvatarUrl: (sender) =>
        `${API_URL}/api/accounts/${encodeURIComponent(sender)}/avatar`,

    saveAppearance: (sender, data) =>

        request(

        `/api/accounts/${encodeURIComponent(sender)}/appearance`,

        {

            method: "PUT",

            body: JSON.stringify(data),

        }

        ),

    },

campaigns: {
    addAccount: (id, senderId) => request(`/api/campaigns/${encodeURIComponent(id)}/accounts`, {
      method: "POST", body: JSON.stringify({ senderId }),
    }),
    simulation: (id) => request(`/api/campaigns/${encodeURIComponent(id)}/simulation`),
    simulationAction: (id, action) => request(`/api/campaigns/${encodeURIComponent(id)}/simulation/${encodeURIComponent(action)}`, { method: "POST" }),


    accounts: (id) =>

    request(`/api/campaigns/${encodeURIComponent(id)}/accounts`),

    setStatus: (id, status) =>

    request(`/api/campaigns/${encodeURIComponent(id)}/status`, {

        method: "POST",

        body: JSON.stringify({ status }),

    }),

    startTest: (id) =>
        request(`/api/campaigns/${encodeURIComponent(id)}/test/start`, {
            method: "POST",
        }),

    stopTest: (id) =>
        request(`/api/campaigns/${encodeURIComponent(id)}/test/stop`, {
            method: "POST",
        }),

    testReport: (id) =>
        request(`/api/campaigns/${encodeURIComponent(id)}/test/report`),

  list: () => request("/api/campaigns"),

    preflight: (id) =>

    request(`/api/campaigns/${encodeURIComponent(id)}/preflight`),

    checkWorker: (id) =>

    request(`/api/campaigns/${encodeURIComponent(id)}/worker/check`, {

        method: "POST",

    }),

    dryRun: (id) =>
        request(`/api/campaigns/${encodeURIComponent(id)}/worker/dry-run`, {
            method: "POST",
        }),

  create: (data) =>

    request("/api/campaigns", {

      method: "POST",

      body: JSON.stringify(data),

    }),

    get: (id) =>
      request(`/api/campaigns/${encodeURIComponent(id)}`),

    targets: (id) =>
      request(`/api/campaigns/${encodeURIComponent(id)}/targets`),
  },

  settings: {
    telegram: () => request("/api/settings/telegram"),
    saveTelegram: (data) => request("/api/settings/telegram", { method: "PUT", body: JSON.stringify(data) }),
    testLogBot: () => request("/api/settings/connection-test", { method: "POST" }),
    get: () => request("/api/settings"),
    save: (data) => request("/api/settings", {
      method: "PUT",
      body: JSON.stringify({ ...data.limits, ...data.timings }),
    }),
  },
};

export default teggerClient;