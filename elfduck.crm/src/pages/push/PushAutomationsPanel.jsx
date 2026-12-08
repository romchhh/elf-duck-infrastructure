import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Smartphone } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/use-toast";
import TelegramMessageEditor from "@/components/TelegramMessageEditor";
import { PUSH_PREVIEW_CLASS, renderPushPreviewHtml } from "@/lib/pushPreviewHtml";
import { cn } from "@/lib/utils";
import { crmFetchJson } from "@/lib/crmFetch";
import { compressImageForUpload } from "@/lib/compressImage";

const EVENTS = [
  {
    trigger: "first_purchase",
    title: "Первая покупка",
    when: "Заказ выполнен, и это первая покупка клиента.",
    delayMode: "after",
    presets: [
      { minutes: 0, label: "Сразу" },
      { minutes: 60, label: "1 час" },
      { minutes: 1440, label: "1 день" },
      { minutes: 4320, label: "3 дня" },
    ],
    placeholder:
      "Спасибо за первый заказ.\n\nВот −10% на следующий: `КОД`",
  },
  {
    trigger: "lead_followup",
    title: "Зашёл и не купил",
    when: "Отсчёт с первого захода в магазин. Если успеет купить — сообщение не уйдёт.",
    delayMode: "days",
    presets: [
      { minutes: 1440, label: "1 день" },
      { minutes: 2880, label: "2 дня" },
      { minutes: 4320, label: "3 дня" },
      { minutes: 10080, label: "7 дней" },
    ],
    placeholder: "Вы заглядывали в ElfDuck.\n\nЗаказ ещё можно оформить со скидкой.",
  },
  {
    trigger: "cashback_expiring",
    title: "Кэшбек сгорает",
    when: "Один раз, за 5 дней до сгорания. В тексте: {amount}, {days}, {date}.",
    delayMode: "none",
    presets: [],
    placeholder:
      "Кэшбек {amount} zł сгорит {date}.\nОсталось {days} дн. — успейте потратить.",
  },
  {
    trigger: "customer_sleeping",
    title: "Клиент заснул",
    when: "Статус «Спящий»: обычный интервал покупок + 12 дней тишины. Креатив выбирается по способу получения последнего заказа: самовывоз или доставка по Варшаве.",
    delayMode: "after",
    dualCreative: true,
    presets: [
      { minutes: 0, label: "Сразу" },
      { minutes: 1440, label: "1 день" },
      { minutes: 4320, label: "3 дня" },
      { minutes: 10080, label: "7 дней" },
    ],
    placeholder: "Давно не виделись.\n\nВернитесь — для вас есть предложение.",
  },
];

const SLEEPING_CHANNELS = [
  { key: "pickup", label: "Самовывоз" },
  { key: "courier", label: "Доставка по Варшаве" },
];

function plural(n, one, few, many) {
  const abs = Math.abs(Number(n) || 0);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function splitDelay(minutes) {
  const value = Math.max(0, Number(minutes || 0));
  if (value > 0 && value % 1440 === 0) return { amount: value / 1440, unit: "days" };
  if (value > 0 && value % 60 === 0) return { amount: value / 60, unit: "hours" };
  return { amount: value, unit: "minutes" };
}

function joinDelay(amount, unit) {
  const value = Math.max(0, Number(amount || 0));
  const max = 14 * 1440;
  if (unit === "days") return Math.min(max, Math.round(value * 1440));
  if (unit === "hours") return Math.min(max, Math.round(value * 60));
  return Math.min(max, Math.round(value));
}

function formatDelay(event, minutes) {
  if (event?.delayMode === "none") return "за 5 дней до сгорания";
  const m = Math.max(0, Number(minutes || 0));
  if (m <= 0) return "сразу";
  if (m % 1440 === 0) {
    const days = m / 1440;
    return `через ${days} ${plural(days, "день", "дня", "дней")}`;
  }
  if (m % 60 === 0) {
    const hours = m / 60;
    return `через ${hours} ${plural(hours, "час", "часа", "часов")}`;
  }
  return `через ${m} ${plural(m, "минуту", "минуты", "минут")}`;
}

function snippet(text) {
  const line = String(text || "")
    .replace(/[*_~`>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!line) return "";
  return line.length > 72 ? `${line.slice(0, 72)}…` : line;
}

function normalizeButtons(buttons = []) {
  return (Array.isArray(buttons) ? buttons : [])
    .map((btn) => ({
      text: String(btn?.text || ""),
      kind: btn?.kind === "url" ? "url" : "web_app",
      path: String(btn?.path || "/"),
      url: String(btn?.url || ""),
    }))
    .filter((btn) => btn.text.trim());
}

function messageFromTemplate(template) {
  if (!template) return null;
  const lang =
    String(template.language || "").trim().toLowerCase() === "pl" ? "pl" : "ru";
  const text = String(template.text || template.preview || "").trim();
  return {
    ru: lang === "ru" ? text : String(template.textRu || "").trim(),
    pl: lang === "pl" ? text : String(template.textPl || "").trim(),
    buttons: normalizeButtons(template.buttons),
    photoUrl: String(template.photoUrl || template.photoPreviewUrl || "").trim(),
    photoFileId: String(template.photoFileId || "").trim(),
    templateId: String(template.id || "").trim(),
  };
}

function creativeFromMessage(message = {}) {
  let ru = String(message.textRu || "").trim();
  let pl = String(message.textPl || "").trim();
  const text = String(message.text || "").trim();
  if (!ru && !pl && text) {
    if (String(message.defaultLanguage || "ru") === "pl") pl = text;
    else ru = text;
  }
  const legacyPhotoUrl = String(
    message.photoUrl || message.photoPreviewUrl || ""
  ).trim();
  const legacyPhotoFileId = String(message.photoFileId || "").trim();
  const photoUrlRu =
    String(message.photoUrlRu || "").trim() ||
    (!message.photoUrlPl ? legacyPhotoUrl : "");
  const photoUrlPl =
    String(message.photoUrlPl || "").trim() ||
    (!message.photoUrlRu ? legacyPhotoUrl : "");
  const photoFileIdRu =
    String(message.photoFileIdRu || "").trim() ||
    (!message.photoFileIdPl ? legacyPhotoFileId : "");
  const photoFileIdPl =
    String(message.photoFileIdPl || "").trim() ||
    (!message.photoFileIdRu ? legacyPhotoFileId : "");

  return {
    ru,
    pl,
    photoUrlRu,
    photoUrlPl,
    photoFileIdRu,
    photoFileIdPl,
    mediaPreviewUrlRu: photoUrlRu,
    mediaPreviewUrlPl: photoUrlPl,
    buttonsRu: normalizeButtons(
      message.buttonsRu?.length
        ? message.buttonsRu
        : message.buttonsPl?.length
          ? []
          : message.buttons
    ),
    buttonsPl: normalizeButtons(
      message.buttonsPl?.length
        ? message.buttonsPl
        : message.buttonsRu?.length
          ? []
          : message.buttons
    ),
    promo: String(message.promo || "").trim(),
    templateId: String(message.templateId || "").trim(),
    templateIdRu: String(message.templateIdRu || "").trim(),
    templateIdPl: String(message.templateIdPl || "").trim(),
  };
}

function draftFromRow(row, event) {
  const saved = Boolean(row?.updatedAt);
  const delay = saved
    ? Math.max(0, Number(row?.delayMinutes || 0))
    : event.delayMode === "days"
      ? 2880
      : 0;

  if (event?.dualCreative) {
    return {
      enabled: row?.enabled === true,
      delayMinutes: String(delay),
      dualCreative: true,
      pickup: creativeFromMessage(row?.messagePickup || row?.message || {}),
      courier: creativeFromMessage(row?.messageCourier || {}),
    };
  }

  return {
    enabled: row?.enabled === true,
    delayMinutes: String(delay),
    dualCreative: false,
    ...creativeFromMessage(row?.message || {}),
  };
}

function getCreativeSlice(draft, channel = "pickup") {
  if (draft?.dualCreative) {
    return draft?.[channel] || draft?.pickup || {};
  }
  return draft || {};
}

function automationMessagePayload(draft) {
  const photoUrlRu = String(draft?.photoUrlRu || "").trim();
  const photoUrlPl = String(draft?.photoUrlPl || "").trim();
  const photoFileIdRu = String(draft?.photoFileIdRu || "").trim();
  const photoFileIdPl = String(draft?.photoFileIdPl || "").trim();
  return {
    text: String(draft?.pl || draft?.ru || "").trim(),
    textRu: String(draft?.ru || "").trim(),
    textPl: String(draft?.pl || "").trim(),
    defaultLanguage: "ru",
    promo: String(draft?.promo || "").trim(),
    photoUrl: photoUrlRu || photoUrlPl,
    photoFileId: photoFileIdRu || photoFileIdPl,
    photoUrlRu,
    photoUrlPl,
    photoFileIdRu,
    photoFileIdPl,
    buttons: normalizeButtons(
      (draft?.buttonsRu || []).some((row) => String(row?.text || "").trim())
        ? draft.buttonsRu
        : draft?.buttonsPl
    ),
    buttonsRu: normalizeButtons(draft?.buttonsRu),
    buttonsPl: normalizeButtons(draft?.buttonsPl),
    templateId: String(draft?.templateId || "").trim(),
    templateIdRu: String(draft?.templateIdRu || "").trim(),
    templateIdPl: String(draft?.templateIdPl || "").trim(),
  };
}

function creativeKey(creative) {
  return {
    ru: String(creative?.ru || ""),
    pl: String(creative?.pl || ""),
    photoUrlRu: String(creative?.photoUrlRu || ""),
    photoUrlPl: String(creative?.photoUrlPl || ""),
    photoFileIdRu: String(creative?.photoFileIdRu || ""),
    photoFileIdPl: String(creative?.photoFileIdPl || ""),
    buttonsRu: creative?.buttonsRu || [],
    buttonsPl: creative?.buttonsPl || [],
    promo: String(creative?.promo || ""),
    templateId: String(creative?.templateId || ""),
    templateIdRu: String(creative?.templateIdRu || ""),
    templateIdPl: String(creative?.templateIdPl || ""),
  };
}

function draftKey(draft) {
  if (draft?.dualCreative) {
    return JSON.stringify({
      enabled: draft?.enabled === true,
      delayMinutes: String(draft?.delayMinutes ?? "0"),
      pickup: creativeKey(draft?.pickup),
      courier: creativeKey(draft?.courier),
    });
  }
  return JSON.stringify({
    enabled: draft?.enabled === true,
    delayMinutes: String(draft?.delayMinutes ?? "0"),
    ...creativeKey(draft),
  });
}

function creativeHasContent(creative) {
  return Boolean(
    String(creative?.ru || "").trim() ||
      String(creative?.pl || "").trim() ||
      String(creative?.photoUrlRu || creative?.photoFileIdRu || "").trim() ||
      String(creative?.photoUrlPl || creative?.photoFileIdPl || "").trim() ||
      String(creative?.promo || "").trim()
  );
}

function hasContent(draft) {
  if (draft?.dualCreative) {
    return (
      creativeHasContent(draft?.pickup) || creativeHasContent(draft?.courier)
    );
  }
  return creativeHasContent(draft);
}

function automationSaveBody(event, draft) {
  const base = {
    enabled: draft?.enabled === true,
    delayMinutes:
      event?.delayMode === "none" ? 0 : Number(draft?.delayMinutes || 0),
  };
  if (event?.dualCreative || draft?.dualCreative) {
    return {
      ...base,
      messagePickup: automationMessagePayload(draft?.pickup),
      messageCourier: automationMessagePayload(draft?.courier),
      message: automationMessagePayload(draft?.pickup),
    };
  }
  return {
    ...base,
    message: automationMessagePayload(draft),
  };
}

async function uploadMedia(file) {
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type)) {
    throw new Error("Можно загрузить JPG, PNG или WEBP");
  }
  const uploadFile = await compressImageForUpload(file, {
    maxEdge: 1920,
    maxBytes: 2.5 * 1024 * 1024,
    quality: 0.85,
  });
  const formData = new FormData();
  formData.append("file", uploadFile, uploadFile.name || "push.jpg");
  const data = await crmFetchJson("/crm/push/upload-media", {
    method: "POST",
    body: formData,
  });
  const photoUrl = String(data?.url || data?.photoPreviewUrl || "").trim();
  return {
    photoUrl,
    photoFileId: String(data?.fileId || "").trim(),
    previewUrl: photoUrl || URL.createObjectURL(uploadFile),
  };
}

export default function PushAutomationsPanel({ templates = [] }) {
  const touchedRef = useRef(new Set());
  const [activeTrigger, setActiveTrigger] = useState("first_purchase");
  const [drafts, setDrafts] = useState({});
  const [editingTrigger, setEditingTrigger] = useState(null);
  const [composeMode, setComposeMode] = useState("template");
  const [lang, setLang] = useState("ru");
  const [sleepingChannel, setSleepingChannel] = useState("pickup");
  const [delayAmount, setDelayAmount] = useState("0");
  const [delayUnit, setDelayUnit] = useState("hours");
  const [togglePending, setTogglePending] = useState("");
  const [enableOfferFor, setEnableOfferFor] = useState(null);
  const [photoUploading, setPhotoUploading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["crm-push-automations"],
    queryFn: () => crmFetchJson("/crm/push/automations"),
    staleTime: 30_000,
  });

  useEffect(() => {
    const automations = data?.automations;
    if (!automations) return;
    setDrafts((current) => {
      const next = { ...current };
      for (const event of EVENTS) {
        if (touchedRef.current.has(event.trigger)) continue;
        next[event.trigger] = draftFromRow(automations[event.trigger], event);
      }
      return next;
    });
  }, [data]);

  const activeEvent =
    EVENTS.find((item) => item.trigger === activeTrigger) || EVENTS[0];
  const serverDraft = draftFromRow(
    data?.automations?.[activeTrigger],
    activeEvent
  );
  const draft = drafts[activeTrigger] || serverDraft;
  const dirty =
    Boolean(drafts[activeTrigger]) &&
    draftKey(draft) !== draftKey(serverDraft);
  const isDualCreative = Boolean(activeEvent.dualCreative || draft.dualCreative);
  const creativeChannel = isDualCreative ? sleepingChannel : "pickup";
  const creative = getCreativeSlice(draft, creativeChannel);

  const setDraft = (updater) => {
    touchedRef.current.add(activeTrigger);
    setDrafts((current) => {
      const prev = current[activeTrigger] || serverDraft;
      const next = typeof updater === "function" ? updater(prev) : updater;
      return { ...current, [activeTrigger]: next };
    });
  };

  const setCreative = (updater) => {
    if (!isDualCreative) {
      setDraft(updater);
      return;
    }
    setDraft((prev) => {
      const prevCreative = prev?.[creativeChannel] || {};
      const nextCreative =
        typeof updater === "function" ? updater(prevCreative) : updater;
      return {
        ...prev,
        [creativeChannel]: nextCreative,
      };
    });
  };

  const activeButtons =
    lang === "pl" ? creative.buttonsPl || [] : creative.buttonsRu || [];
  const previewText = lang === "pl" ? creative.pl : creative.ru;
  const previewPhoto =
    lang === "pl"
      ? creative.mediaPreviewUrlPl || creative.photoUrlPl
      : creative.mediaPreviewUrlRu || creative.photoUrlRu;
  const activePhotoUrl =
    lang === "pl" ? creative.photoUrlPl : creative.photoUrlRu;

  const rowsByTrigger = data?.automations || {};

  const cardState = (event) => {
    const saved = draftFromRow(rowsByTrigger[event.trigger], event);
    const source = drafts[event.trigger] || saved;
    return {
      source,
      unsaved:
        Boolean(drafts[event.trigger]) &&
        draftKey(source) !== draftKey(saved),
    };
  };

  const queryClient = useQueryClient();
  const saveMutation = useMutation({
    mutationFn: () => {
      if (!hasContent(draft)) {
        throw new Error("Напишите текст или добавьте фото");
      }
      if (isDualCreative) {
        if (!creativeHasContent(draft.pickup)) {
          throw new Error("Заполните креатив для самовывоза");
        }
        if (!creativeHasContent(draft.courier)) {
          throw new Error("Заполните креатив для доставки по Варшаве");
        }
      }
      return crmFetchJson(`/crm/push/automations/${activeTrigger}`, {
        method: "PUT",
        body: JSON.stringify(automationSaveBody(activeEvent, draft)),
      });
    },
    onSuccess: async (payload) => {
      touchedRef.current.delete(activeTrigger);
      const saved = payload?.automation;
      if (saved) {
        queryClient.setQueryData(["crm-push-automations"], (prev) => {
          if (!prev?.automations) return prev;
          return {
            ...prev,
            automations: {
              ...prev.automations,
              [activeTrigger]: saved,
            },
          };
        });
      }
      setDrafts((current) => {
        const next = { ...current };
        delete next[activeTrigger];
        return next;
      });
      const stillOff = saved?.enabled !== true;
      setEnableOfferFor(stillOff ? activeTrigger : null);
      toast({
        title: stillOff ? "Сохранено" : "Сценарий сохранён",
        description: stillOff
          ? "Рассылка выключена — её можно включить ниже."
          : undefined,
      });
    },
    onError: (error) => {
      toast({
        title: "Не удалось сохранить",
        description: error?.message || "SAVE_FAILED",
        variant: "destructive",
      });
    },
  });

  const applyTemplate = (id) => {
    const template = (templates || []).find((item) => item.id === id);
    const built = messageFromTemplate(template);
    if (!built) return;
    setCreative((current) => {
      const next = {
        ...current,
        ru:
          lang === "ru"
            ? built.ru || built.pl || current.ru
            : built.ru || current.ru,
        pl:
          lang === "pl"
            ? built.pl || built.ru || current.pl
            : built.pl || current.pl,
        buttonsRu:
          lang === "ru" && built.buttons.length
            ? built.buttons
            : current.buttonsRu,
        buttonsPl:
          lang === "pl" && built.buttons.length
            ? built.buttons
            : current.buttonsPl,
        templateId: built.templateId,
        templateIdRu: lang === "ru" ? built.templateId : current.templateIdRu,
        templateIdPl: lang === "pl" ? built.templateId : current.templateIdPl,
      };
      if (lang === "pl") {
        next.photoUrlPl = built.photoUrl || current.photoUrlPl;
        next.photoFileIdPl = built.photoFileId || current.photoFileIdPl;
        next.mediaPreviewUrlPl = built.photoUrl || current.mediaPreviewUrlPl;
      } else {
        next.photoUrlRu = built.photoUrl || current.photoUrlRu;
        next.photoFileIdRu = built.photoFileId || current.photoFileIdRu;
        next.mediaPreviewUrlRu = built.photoUrl || current.mediaPreviewUrlRu;
      }
      return next;
    });
  };

  const onPhoto = async (file) => {
    if (!file) return;
    setPhotoUploading(true);
    try {
      const uploaded = await uploadMedia(file);
      const previewKey =
        lang === "pl" ? "mediaPreviewUrlPl" : "mediaPreviewUrlRu";
      if (creative[previewKey]?.startsWith("blob:")) {
        URL.revokeObjectURL(creative[previewKey]);
      }
      setCreative((current) =>
        lang === "pl"
          ? {
              ...current,
              photoUrlPl: uploaded.photoUrl,
              photoFileIdPl: uploaded.photoFileId,
              mediaPreviewUrlPl: uploaded.previewUrl,
            }
          : {
              ...current,
              photoUrlRu: uploaded.photoUrl,
              photoFileIdRu: uploaded.photoFileId,
              mediaPreviewUrlRu: uploaded.previewUrl,
            }
      );
    } catch (error) {
      toast({
        title: "Не удалось загрузить фото",
        description: error?.message,
        variant: "destructive",
      });
    } finally {
      setPhotoUploading(false);
    }
  };

  const clearPhoto = () => {
    const previewKey =
      lang === "pl" ? "mediaPreviewUrlPl" : "mediaPreviewUrlRu";
    if (creative[previewKey]?.startsWith("blob:")) {
      URL.revokeObjectURL(creative[previewKey]);
    }
    setCreative((current) =>
      lang === "pl"
        ? {
            ...current,
            photoUrlPl: "",
            photoFileIdPl: "",
            mediaPreviewUrlPl: "",
          }
        : {
            ...current,
            photoUrlRu: "",
            photoFileIdRu: "",
            mediaPreviewUrlRu: "",
          }
    );
  };

  const delayValue = Number(draft.delayMinutes || 0);

  const summary = useMemo(() => {
    const on = EVENTS.filter((event) => {
      const saved = draftFromRow(rowsByTrigger[event.trigger], event);
      const source = drafts[event.trigger] || saved;
      return source.enabled;
    }).length;
    return `${on} из ${EVENTS.length} включено`;
  }, [drafts, rowsByTrigger]);

  const templateName = (id) => {
    const item = (templates || []).find((row) => row.id === id);
    return String(item?.name || item?.title || "").trim();
  };

  const templateLanguage = (template) =>
    String(template?.language || "ru").trim().toLowerCase() === "pl"
      ? "pl"
      : "ru";

  const langLabel = (source, language) => {
    const text = String(language === "pl" ? source.pl : source.ru).trim();
    if (!text) return "";
    const storedId =
      language === "pl" ? source.templateIdPl : source.templateIdRu;
    const storedName = templateName(storedId);
    if (storedName) return storedName;
    const legacy = (templates || []).find((row) => row.id === source.templateId);
    if (legacy && templateLanguage(legacy) === language) {
      return templateName(legacy.id);
    }
    const compact = text.replace(/\s+/g, " ");
    const match = (templates || []).find((row) => {
      if (templateLanguage(row) !== language) return false;
      const body = String(row.text || row.preview || "")
        .replace(/\s+/g, " ")
        .trim();
      return body && body === compact;
    });
    return match
      ? String(match.name || match.title || "").trim()
      : snippet(text);
  };

  const listCaption = (event, source) => {
    const delay = formatDelay(event, source.delayMinutes);
    if (event?.dualCreative || source?.dualCreative) {
      const pickupBit = creativeHasContent(source.pickup)
        ? snippet(source.pickup?.ru || source.pickup?.pl)
        : "";
      const courierBit = creativeHasContent(source.courier)
        ? snippet(source.courier?.ru || source.courier?.pl)
        : "";
      const parts = [
        pickupBit ? `Самовывоз: ${pickupBit}` : "",
        courierBit ? `Варшава: ${courierBit}` : "",
      ].filter(Boolean);
      if (!parts.length) return `${delay} · Два креатива не заполнены`;
      return `${delay} · ${parts.join(" · ")}`;
    }
    const parts = [
      source.pl ? `PL ${langLabel(source, "pl")}` : "",
      source.ru ? `RU ${langLabel(source, "ru")}` : "",
    ].filter(Boolean);
    if (!parts.length) return `${delay} · Шаблон не выбран`;
    return `${delay} · ${parts.join(" / ")}`;
  };

  const langTemplates = (templates || []).filter((template) => {
    const language =
      String(template.language || "ru").trim().toLowerCase() === "pl"
        ? "pl"
        : "ru";
    return language === lang;
  });

  const openEdit = (trigger) => {
    const event = EVENTS.find((item) => item.trigger === trigger) || EVENTS[0];
    const source =
      drafts[trigger] || draftFromRow(rowsByTrigger[trigger], event);
    const split = splitDelay(source.delayMinutes);
    setDelayAmount(String(split.amount));
    setDelayUnit(split.unit);
    setLang("ru");
    setSleepingChannel("pickup");
    const openCreative = event.dualCreative
      ? source.pickup || {}
      : source;
    setComposeMode(
      openCreative.templateId || !(openCreative.ru || openCreative.pl)
        ? "template"
        : "manual"
    );
    setActiveTrigger(trigger);
    setEditingTrigger(trigger);
    setEnableOfferFor(null);
  };

  const changeDelay = (amount, unit) => {
    setDelayAmount(String(amount));
    setDelayUnit(unit);
    setDraft((current) => ({
      ...current,
      delayMinutes: String(joinDelay(amount, unit)),
    }));
  };

  const toggleRow = async (event) => {
    const saved = draftFromRow(rowsByTrigger[event.trigger], event);
    const source = drafts[event.trigger] || saved;
    const next = { ...source, enabled: !source.enabled };
    const sleepingIncomplete =
      (event.dualCreative || next.dualCreative) &&
      (!creativeHasContent(next.pickup) || !creativeHasContent(next.courier));
    if (next.enabled && (!hasContent(next) || sleepingIncomplete)) {
      toast({
        title: sleepingIncomplete
          ? "Заполните оба креатива"
          : "Сначала выберите шаблон",
        description: sleepingIncomplete
          ? "Нужны тексты для самовывоза и доставки по Варшаве."
          : "Откройте редактирование и укажите готовый текст.",
      });
      openEdit(event.trigger);
      return;
    }

    setTogglePending(event.trigger);
    try {
      const payload = await crmFetchJson(
        `/crm/push/automations/${event.trigger}`,
        {
          method: "PUT",
          body: JSON.stringify(automationSaveBody(event, next)),
        }
      );
      touchedRef.current.delete(event.trigger);
      const savedRow = payload?.automation;
      if (savedRow) {
        queryClient.setQueryData(["crm-push-automations"], (prev) => {
          if (!prev?.automations) return prev;
          return {
            ...prev,
            automations: {
              ...prev.automations,
              [event.trigger]: savedRow,
            },
          };
        });
      }
      setDrafts((current) => {
        const copy = { ...current };
        delete copy[event.trigger];
        return copy;
      });
      if (next.enabled) setEnableOfferFor(null);
    } catch (error) {
      toast({
        title: "Не удалось переключить",
        description: error?.message || "SAVE_FAILED",
        variant: "destructive",
      });
    } finally {
      setTogglePending("");
    }
  };

  return (
    <section className="rounded-2xl surface-card p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-heading text-[15px] font-semibold text-foreground">
            Автоматические рассылки
          </h3>
          <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-muted-2">
            {editingTrigger
              ? "Шаблон или свой текст, язык и когда отправить."
              : "Включите сценарий тумблером. Текст и время — в редактировании."}
          </p>
        </div>
        <p className="text-[12px] tabular-nums text-muted-2">{summary}</p>
      </div>

      {isLoading ? (
        <div className="mt-4 space-y-2">
          {EVENTS.map((event) => (
            <div
              key={event.trigger}
              className="h-14 animate-pulse rounded-xl bg-[hsl(232_18%_12%)]"
            />
          ))}
        </div>
      ) : editingTrigger ? (
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEditingTrigger(null)}
                className="text-[12px] text-muted-2 hover:text-foreground"
              >
                ← К списку
              </button>
              <p className="text-[13px] font-medium text-foreground">
                {activeEvent.title}
              </p>
            </div>
            <p className="text-[12px] leading-relaxed text-muted-2">
              {activeEvent.when}
            </p>

            {isDualCreative ? (
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-2">
                  Креатив по способу получения
                </p>
                <div className="mt-1.5 inline-flex flex-wrap rounded-lg border border-border bg-[hsl(232_26%_7%)] p-0.5">
                  {SLEEPING_CHANNELS.map((item) => {
                    const slice = getCreativeSlice(draft, item.key);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setSleepingChannel(item.key);
                          setComposeMode(
                            slice.templateId || !(slice.ru || slice.pl)
                              ? "template"
                              : "manual"
                          );
                        }}
                        className={cn(
                          "rounded-md px-3 py-1.5 text-[12px] font-medium",
                          sleepingChannel === item.key
                            ? "bg-[hsl(255_100%_68%/0.18)] text-foreground"
                            : "text-muted-2 hover:text-foreground"
                        )}
                      >
                        {item.label}
                        {creativeHasContent(slice) ? " ✓" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-2">
                Язык
              </p>
              <div className="mt-1.5 inline-flex rounded-lg border border-border bg-[hsl(232_26%_7%)] p-0.5">
                {[
                  { key: "ru", label: "Русский" },
                  { key: "pl", label: "Polski" },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setLang(item.key)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-[12px] font-medium",
                      lang === item.key
                        ? "bg-[hsl(255_100%_68%/0.18)] text-foreground"
                        : "text-muted-2 hover:text-foreground"
                    )}
                  >
                    {item.label}
                    {String(creative[item.key] || "").trim() ? " ✓" : ""}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-2">
                Текст
              </p>
              <div className="mt-1.5 inline-flex rounded-lg border border-border bg-[hsl(232_26%_7%)] p-0.5">
                {[
                  { key: "template", label: "Шаблон" },
                  { key: "manual", label: "Написать самому" },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setComposeMode(item.key)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-[12px] font-medium",
                      composeMode === item.key
                        ? "bg-[hsl(255_100%_68%/0.18)] text-foreground"
                        : "text-muted-2 hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {composeMode === "template" ? (
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-2">
                  Шаблоны ({lang === "pl" ? "PL" : "RU"})
                </p>
                {langTemplates.length ? (
                  <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                    {langTemplates.map((template) => {
                      const selected = creative.templateId === template.id;
                      const preview = String(
                        template.preview || template.text || ""
                      )
                        .replace(/[*_~`>|]/g, "")
                        .replace(/\s+/g, " ")
                        .trim();
                      return (
                        <button
                          key={template.id}
                          type="button"
                          onClick={() => applyTemplate(template.id)}
                          className={cn(
                            "rounded-xl border px-3 py-2 text-left",
                            selected
                              ? "border-[hsl(255_100%_68%/0.55)] bg-[hsl(255_100%_68%/0.08)]"
                              : "border-border hover:border-[hsl(255_20%_40%)]"
                          )}
                        >
                          <div className="text-[12px] font-medium text-foreground">
                            {template.name || template.title || "Без названия"}
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-muted-2">
                            {preview || "Пустой текст"}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-1.5 text-[12px] text-amber-200/90">
                    Нет шаблонов на {lang === "pl" ? "польском" : "русском"}.
                    Нажмите «Написать самому» или создайте шаблон в форме выше.
                  </p>
                )}
              </div>
            ) : null}

            {activeEvent.delayMode === "none" ? (
              <p className="text-[12px] text-muted-2">
                Время фиксировано: за 5 дней до сгорания кэшбека.
              </p>
            ) : (
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-2">
                  Когда отправить
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max={delayUnit === "days" ? 14 : delayUnit === "hours" ? 336 : 20160}
                    value={delayAmount}
                    onChange={(event) =>
                      changeDelay(event.target.value, delayUnit)
                    }
                    className="input-base w-24"
                  />
                  <div className="inline-flex rounded-lg border border-border p-0.5">
                    {[
                      { key: "minutes", label: "мин" },
                      { key: "hours", label: "час" },
                      { key: "days", label: "дней" },
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => changeDelay(delayAmount, item.key)}
                        className={cn(
                          "rounded-md px-2.5 py-1.5 text-[12px]",
                          delayUnit === item.key
                            ? "bg-[hsl(255_100%_68%/0.18)] text-foreground"
                            : "text-muted-2 hover:text-foreground"
                        )}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[12px] text-muted-2">
                    {formatDelay(activeEvent, delayValue)}
                  </span>
                </div>
              </div>
            )}

            {composeMode === "manual" ? (
            <TelegramMessageEditor
              lang={lang}
              onLangChange={setLang}
              values={{ ru: creative.ru, pl: creative.pl }}
              onChange={(next) =>
                setCreative((current) => ({
                  ...current,
                  ru: next.ru,
                  pl: next.pl,
                  templateId: "",
                  templateIdRu:
                    next.ru === current.ru ? current.templateIdRu : "",
                  templateIdPl:
                    next.pl === current.pl ? current.templateIdPl : "",
                }))
              }
              rows={8}
              placeholder={
                isDualCreative && sleepingChannel === "courier"
                  ? "Давно не виделись.\n\nДоставка по Варшаве за наш счёт от 200 zł.\n+15 zł по промокоду WELCOME_15"
                  : isDualCreative && sleepingChannel === "pickup"
                    ? "Давно не виделись.\n\nЖдём вас на самовывозе — загляните за новыми вкусами."
                    : activeEvent.placeholder
              }
              hint="Этот текст уйдёт выбранным языком. Второй язык задайте переключателем сверху."
              showLangSwitch={false}
              showPreview={false}
              showPhoto
              photoUrl={activePhotoUrl}
              photoUploading={photoUploading}
              photoLabelEmpty="Без фото"
              photoAddLabel="Добавить фото"
              photoHint={`Фото для ${lang === "pl" ? "PL" : "RU"} — у другой языка своё.`}
              clearPhotoLabel="Убрать фото"
              onPhotoFile={onPhoto}
              onClearPhoto={clearPhoto}
            />
            ) : null}

            {composeMode === "manual" ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-wider text-muted-2">
                  Кнопки · {lang === "pl" ? "PL" : "RU"}
                </p>
                <button
                  type="button"
                  className="text-[12px] text-[hsl(255_100%_75%)] hover:underline"
                  onClick={() =>
                    setCreative((current) => {
                      const key = lang === "pl" ? "buttonsPl" : "buttonsRu";
                      return {
                        ...current,
                        [key]: [
                          ...(current[key] || []),
                          {
                            text: lang === "pl" ? "Otwórz sklep" : "Открыть магазин",
                            kind: "web_app",
                            path: "/",
                            url: "",
                          },
                        ],
                      };
                    })
                  }
                >
                  Добавить
                </button>
              </div>
              {activeButtons.length ? (
                <div className="space-y-2">
                  {activeButtons.map((btn, index) => (
                    <div
                      key={`auto-btn-${index}`}
                      className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
                    >
                      <input
                        value={btn.text}
                        onChange={(event) => {
                          const text = event.target.value;
                          const key = lang === "pl" ? "buttonsPl" : "buttonsRu";
                          setCreative((current) => ({
                            ...current,
                            [key]: (current[key] || []).map((row, i) =>
                              i === index ? { ...row, text } : row
                            ),
                          }));
                        }}
                        placeholder="Текст кнопки"
                        className="input-base"
                      />
                      <input
                        value={btn.kind === "url" ? btn.url : btn.path || "/"}
                        onChange={(event) => {
                          const value = event.target.value;
                          const external = /^https?:\/\//i.test(value.trim());
                          const key = lang === "pl" ? "buttonsPl" : "buttonsRu";
                          setCreative((current) => ({
                            ...current,
                            [key]: (current[key] || []).map((row, i) =>
                              i === index
                                ? {
                                    ...row,
                                    kind: external ? "url" : "web_app",
                                    path: external ? "/" : value,
                                    url: external ? value.trim() : "",
                                  }
                                : row
                            ),
                          }));
                        }}
                        placeholder="Путь / или https://…"
                        className="input-base"
                      />
                      <button
                        type="button"
                        className="rounded-lg border border-border px-2 text-[12px] text-muted-2 hover:text-foreground"
                        onClick={() => {
                          const key = lang === "pl" ? "buttonsPl" : "buttonsRu";
                          setCreative((current) => ({
                            ...current,
                            [key]: (current[key] || []).filter(
                              (_row, i) => i !== index
                            ),
                          }));
                        }}
                      >
                        Убрать
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-muted-2">
                  Без кнопки сообщение уйдёт просто текстом.
                </p>
              )}
            </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || !hasContent(draft)}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-[hsl(255_100%_68%)] px-4 text-[12px] font-semibold text-[hsl(232_40%_10%)] disabled:opacity-50"
              >
                {saveMutation.isPending ? "Сохраняем…" : "Сохранить"}
              </button>
              {dirty ? (
                <span className="text-[12px] text-amber-200/90">
                  Есть несохранённые правки
                </span>
              ) : null}
            </div>
            {enableOfferFor === activeTrigger && !dirty && !draft.enabled ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[hsl(142_55%_42%/0.35)] bg-[hsl(142_55%_38%/0.1)] px-3 py-2.5">
                <p className="min-w-0 flex-1 text-[13px] text-foreground">
                  Включить эту рассылку?
                </p>
                <button
                  type="button"
                  disabled={Boolean(togglePending)}
                  onClick={() => toggleRow(activeEvent)}
                  className="inline-flex h-8 items-center rounded-lg bg-[hsl(142_55%_38%)] px-3 text-[12px] font-semibold text-white disabled:opacity-50"
                >
                  {togglePending === activeTrigger ? "Включаем…" : "Включить"}
                </button>
                <button
                  type="button"
                  onClick={() => setEnableOfferFor(null)}
                  className="inline-flex h-8 items-center rounded-lg px-2 text-[12px] text-muted-2 hover:text-foreground"
                >
                  Не сейчас
                </button>
              </div>
            ) : null}
          </div>

          <aside className="lg:sticky lg:top-4">
            <p className="text-[11px] uppercase tracking-wider text-muted-2">
              Как увидит клиент
            </p>
            <div className="mt-2 rounded-[24px] border border-border bg-[hsl(232_26%_6%)] p-3">
              <div className="mb-3 flex items-center justify-between text-[10px] text-muted-2">
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="h-3 w-3" />
                  {lang === "pl" ? "Polski" : "Русский"}
                </span>
                <span>{formatDelay(activeEvent, delayValue)}</span>
              </div>
              <div className="rounded-xl bg-[hsl(234_22%_11%)] p-3">
                {previewPhoto ? (
                  <img
                    src={previewPhoto}
                    alt=""
                    className="mb-2 max-h-36 w-full rounded-lg object-cover"
                  />
                ) : null}
                <div
                  className={PUSH_PREVIEW_CLASS}
                  dangerouslySetInnerHTML={{
                    __html: renderPushPreviewHtml(
                      previewText || "Выберите шаблон"
                    ),
                  }}
                />
                {activeButtons
                  .filter((btn) => btn.text.trim())
                  .map((btn) => (
                    <div
                      key={btn.text}
                      className="mt-2 rounded-md border border-[hsl(255_100%_68%/0.35)] px-2 py-1 text-center text-[11px] font-medium text-[hsl(255_100%_75%)]"
                    >
                      {btn.text}
                    </div>
                  ))}
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-border/70">
          {EVENTS.map((event) => {
            const { source } = cardState(event);
            return (
              <div
                key={event.trigger}
                className="flex items-center gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-foreground">
                    {event.title}
                  </div>
                  <p className="mt-0.5 text-[12px] leading-snug text-muted-2">
                    {listCaption(event, source)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(event.trigger)}
                  className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-[12px] text-foreground hover:border-[hsl(255_100%_68%/0.45)]"
                >
                  Редактировать
                </button>
                <Switch
                  checked={source.enabled}
                  disabled={Boolean(togglePending)}
                  aria-label={`${source.enabled ? "Выключить" : "Включить"} ${event.title}`}
                  onCheckedChange={() => {
                    if (togglePending) return;
                    toggleRow(event);
                  }}
                  className="data-[state=checked]:bg-[hsl(142_55%_38%)] data-[state=unchecked]:bg-[hsl(232_16%_28%)] [&>span]:bg-white"
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
