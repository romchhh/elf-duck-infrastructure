import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChevronRight,
  LayoutDashboard,
  RefreshCw,
  Settings2,
  Trophy,
  Users,
} from "lucide-react";
import { crmFetchJson, CRM_API_URL } from "@/lib/crmFetch";
import { compressImageForUpload } from "@/lib/compressImage";
import TelegramMessageEditor from "@/components/TelegramMessageEditor";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

const STATUS_LABELS = {
  open: "Приём участников",
  drawn: "Итоги готовы",
  credited: "Призы начислены",
  notified: "Уведомления отправлены",
};

const STATUS_BADGE = {
  open: "border-[hsl(214_84%_60%/0.35)] bg-[hsl(214_84%_60%/0.12)] text-[hsl(214_90%_72%)]",
  drawn: "border-[hsl(36_92%_56%/0.35)] bg-[hsl(36_92%_56%/0.12)] text-[hsl(36_90%_64%)]",
  credited: "border-[hsl(142_64%_47%/0.35)] bg-[hsl(142_64%_47%/0.12)] text-[hsl(142_70%_60%)]",
  notified: "border-[hsl(255_100%_68%/0.35)] bg-[hsl(255_100%_68%/0.12)] text-[hsl(255_100%_75%)]",
};

function formatMonthLabel(monthKey) {
  const [y, m] = String(monthKey || "").split("-");
  if (!y || !m) return monthKey;
  const d = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(d.getTime())) return monthKey;
  return d.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
}

function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatClientLabel(row) {
  if (row?.username) return `@${row.username}`;
  const name = [row?.firstName, row?.lastName].filter(Boolean).join(" ").trim();
  return name || "—";
}

function formatZl(value) {
  return `${Number(value || 0).toFixed(2)} zł`;
}

function formatPct(value, withSign = false) {
  const n = Number(value || 0);
  const abs = Math.abs(n).toFixed(1);
  if (!withSign) return `${abs}%`;
  if (n > 0) return `+${abs}%`;
  if (n < 0) return `−${abs}%`;
  return `${abs}%`;
}

function ImpactBadge({ preliminary, final }) {
  if (final) {
    return (
      <span className="inline-flex rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
        Итог 60 дней
      </span>
    );
  }
  if (preliminary) {
    return (
      <span className="inline-flex rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-100">
        Предварительно
      </span>
    );
  }
  return null;
}

function ImpactSummaryCard({ impact }) {
  if (!impact?.summary) return null;
  const comparable = impact.summary.comparable || {};
  const all = impact.summary.allWinners || {};
  const short = impact.summary.shortHistory || {};
  return (
    <div className="rounded-2xl surface-card space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-semibold">Влияние на покупки</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-2">
            Сравнение {impact.windowDays || 0} из {impact.maxWindowDays || 60}{" "}
            дней до и после определения победителей — одинаковая длина с обеих
            сторон. Касса и средний чек — по фактической оплате после списания
            кэшбэка. В сравнении кассы только клиенты с ≥2 покупками за 60 дней
            до розыгрыша.
          </p>
        </div>
        <ImpactBadge preliminary={impact.preliminary} final={impact.final} />
      </div>

      <div className="rounded-xl border border-[hsl(255_100%_68%/0.25)] bg-[hsl(255_100%_68%/0.08)] px-3 py-2.5 text-[13px] leading-snug text-foreground">
        {impact.summary.headline}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Касса (сравнимые)"
          value={`${formatZl(comparable.revenueBeforeZl)} → ${formatZl(
            comparable.revenueAfterZl
          )}`}
          small
        />
        <Metric
          label="Δ кассы"
          value={`${formatZl(comparable.revenueDeltaZl)} (${formatPct(
            comparable.revenueDeltaPct,
            true
          )})`}
          small
        />
        <Metric
          label="Заказы (сравнимые)"
          value={`${comparable.ordersBefore ?? 0} → ${comparable.ordersAfter ?? 0}`}
          small
        />
        <Metric
          label="Δ заказов"
          value={`${Number(comparable.ordersDelta || 0) >= 0 ? "+" : ""}${
            comparable.ordersDelta ?? 0
          } (${formatPct(comparable.ordersDeltaPct, true)})`}
          small
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Рост кассы у"
          value={`${comparable.revenueGrewCount ?? 0} / ${comparable.count ?? 0} (${formatPct(
            comparable.count
              ? (Number(comparable.revenueGrewCount || 0) / comparable.count) * 100
              : 0
          )})`}
          small
        />
        <Metric
          label="Повторный заказ"
          value={`${all.repeatOrderCount ?? 0} / ${all.count ?? 0} (${formatPct(
            all.repeatOrderPct
          )})`}
          small
        />
        <Metric
          label="Воспользовались призом"
          value={`${all.prizeUsedCount ?? 0} / ${all.count ?? 0} (${formatPct(
            all.prizeUsedPct
          )})`}
          small
        />
        <Metric
          label="Остаток призов"
          value={formatZl(all.prizeRemainingZl)}
          small
        />
      </div>

      {(short.count ?? 0) > 0 ? (
        <div className="rounded-xl border border-border/60 px-3 py-2 text-[12px] text-muted-foreground">
          Короткая история (меньше 2 покупок до):{" "}
          <b className="text-foreground">{short.count}</b> чел. · после
          выигрыша{" "}
          <b className="text-foreground">{short.ordersAfter ?? 0}</b> зак. ·
          оплатили{" "}
          <b className="text-foreground">{formatZl(short.paidAfterZl)}</b>
        </div>
      ) : null}
    </div>
  );
}

const DEFAULT_WINNER_MESSAGE_RU =
  "Поздравляем! Вы победили в нашей новой рубрике „ElfDuck раздаёт 2 000 zł“. Ваш выигрыш в размере {amount} zł уже начислен на баланс.";

const DEFAULT_WINNER_MESSAGE_PL =
  "Gratulacje! Wygrałeś w rubryce „ElfDuck rozdaje 2 000 zł”. Twoja wygrana {amount} zł została już dodana do salda cashbacku.";

function defaultWinnerBannerUrl(lang) {
  if (!CRM_API_URL) return "";
  const suffix = lang === "pl" ? "pl" : "ru";
  return `${CRM_API_URL}/giveaway-media/giveaway-winner-${suffix}.webp`;
}

function StatusPill({ status }) {
  const key = String(status || "open");
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
        STATUS_BADGE[key] || STATUS_BADGE.open
      )}
    >
      {STATUS_LABELS[key] || key}
    </span>
  );
}

const DEFAULT_TIERS = [
  { fromPlace: 1, toPlace: 5, amountZl: 150 },
  { fromPlace: 6, toPlace: 10, amountZl: 100 },
  { fromPlace: 11, toPlace: 25, amountZl: 50 },
];

function tiersPrizeSum(winnerCount, tiers) {
  const count = Math.max(1, Number(winnerCount || 1));
  let total = 0;
  for (let place = 1; place <= count; place += 1) {
    const tier = (tiers || []).find(
      (row) =>
        place >= Number(row.fromPlace || 0) && place <= Number(row.toPlace || 0)
    );
    total += Number(tier?.amountZl || 0);
  }
  return Number(total.toFixed(2));
}

function tierPlaceCount(tier) {
  const from = Math.round(Number(tier?.fromPlace || 0));
  const to = Math.round(Number(tier?.toPlace || from));
  if (from < 1 || to < from) return 0;
  return to - from + 1;
}

function tierSubtotalZl(tier) {
  return Number((tierPlaceCount(tier) * Number(tier?.amountZl || 0)).toFixed(2));
}

function analyzeGiveawayTiers(winnerCount, tiers) {
  const totalWinners = Math.max(
    1,
    Math.min(200, Math.round(Number(winnerCount || 1)))
  );
  const rows = Array.isArray(tiers) ? tiers : [];
  const placeToTierIndex = new Map();
  const warnings = [];

  rows.forEach((tier, index) => {
    const from = Math.round(Number(tier?.fromPlace || 0));
    const to = Math.round(Number(tier?.toPlace || 0));
    if (from < 1 || to < from) {
      warnings.push({
        id: `bad-range-${index}`,
        text: `Строка ${index + 1}: «с места» должно быть не больше «по место».`,
      });
      return;
    }
    if (to > totalWinners) {
      warnings.push({
        id: `over-${index}`,
        text: `Строка ${index + 1}: указаны места до ${to}, а победителей только ${totalWinners}.`,
      });
    }
    const top = Math.min(to, totalWinners);
    for (let p = from; p <= top; p += 1) {
      if (placeToTierIndex.has(p)) {
        warnings.push({
          id: `dup-${p}-${index}`,
          text: `Место ${p} попадает в несколько строк — оставьте одну.`,
        });
      } else {
        placeToTierIndex.set(p, index);
      }
    }
  });

  const missing = [];
  for (let p = 1; p <= totalWinners; p += 1) {
    if (!placeToTierIndex.has(p)) missing.push(p);
  }
  if (missing.length) {
    const preview =
      missing.length <= 6
        ? missing.join(", ")
        : `${missing.slice(0, 4).join(", ")}… (всего ${missing.length})`;
    warnings.push({
      id: "missing",
      text: `Для мест ${preview} не задана сумма приза.`,
    });
  }

  const breakdown = rows.map((tier, index) => ({
    index,
    from: Math.round(Number(tier?.fromPlace || 0)),
    to: Math.round(Number(tier?.toPlace || 0)),
    amountZl: Number(tier?.amountZl || 0),
    people: tierPlaceCount(tier),
    subtotal: tierSubtotalZl(tier),
  }));

  const pool = tiersPrizeSum(totalWinners, rows);
  const uniqueWarnings = warnings.filter(
    (w, i, arr) => arr.findIndex((x) => x.text === w.text) === i
  );

  return {
    totalWinners,
    pool,
    breakdown,
    warnings: uniqueWarnings,
    ok: uniqueWarnings.length === 0 && missing.length === 0,
    missingPlaces: missing,
  };
}

function suggestNextPrizeGroup(winnerCount, tiers) {
  const analysis = analyzeGiveawayTiers(winnerCount, tiers);
  const missing = analysis.missingPlaces || [];
  if (missing.length) {
    const from = missing[0];
    let to = from;
    while (missing.includes(to + 1) && to < analysis.totalWinners) to += 1;
    const ref =
      (tiers || []).find((t) => Number(t?.amountZl) > 0) ||
      DEFAULT_TIERS[DEFAULT_TIERS.length - 1];
    return {
      fromPlace: from,
      toPlace: to,
      amountZl: Number(ref?.amountZl || 50),
    };
  }
  const count = analysis.totalWinners;
  const maxTo = (tiers || []).reduce(
    (m, t) => Math.max(m, Number(t?.toPlace || 0)),
    0
  );
  const from = Math.min(count, maxTo + 1);
  return { fromPlace: from, toPlace: count, amountZl: 50 };
}

function formatPlaceRange(from, to) {
  const a = Math.round(Number(from || 0));
  const b = Math.round(Number(to || a));
  if (a === b) return `${a}-е место`;
  return `места ${a}–${b}`;
}

export default function Giveaway() {
  const queryClient = useQueryClient();
  const [selectedMonthKey, setSelectedMonthKey] = useState(null);
  const [participantQuery, setParticipantQuery] = useState("");
  const [winnerQuery, setWinnerQuery] = useState("");
  const [drawPhrase, setDrawPhrase] = useState("");
  const [creditPhrase, setCreditPhrase] = useState("");
  const [notifyPhrase, setNotifyPhrase] = useState("");
  const [clearPhrase, setClearPhrase] = useState("");
  const [settingsDraft, setSettingsDraft] = useState(null);
  const [detailTab, setDetailTab] = useState("overview");
  const [messageDraft, setMessageDraft] = useState(null);
  const [messageLang, setMessageLang] = useState("ru");
  const [rulesLang, setRulesLang] = useState("ru");
  const [photoUploading, setPhotoUploading] = useState(false);

  const {
    data: monthsData,
    isLoading: monthsLoading,
    refetch: refetchMonths,
  } = useQuery({
    queryKey: ["crm-giveaway-months"],
    queryFn: () => crmFetchJson("/crm/giveaway/months"),
  });

  const months = monthsData?.months || [];

  const {
    data,
    isLoading: detailLoading,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ["crm-giveaway-current", selectedMonthKey],
    queryFn: () =>
      crmFetchJson(
        `/crm/giveaway/current?monthKey=${encodeURIComponent(selectedMonthKey)}`
      ),
    enabled: Boolean(selectedMonthKey),
    refetchInterval: selectedMonthKey ? 30_000 : false,
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["crm-giveaway-months"] });
    await queryClient.invalidateQueries({ queryKey: ["crm-giveaway-current"] });
  };

  const settingsSyncKey = data?.settings
    ? `${selectedMonthKey}:${String(data?.month?.updatedAt || "ready")}`
    : "";

  React.useEffect(() => {
    setWinnerQuery("");
    setParticipantQuery("");
  }, [selectedMonthKey]);

  React.useEffect(() => {
    if (!settingsSyncKey || !data?.settings) return;
    setSettingsDraft({
      winnerCount: Number(data.settings.winnerCount || 25),
      prizeTiers: (data.settings.prizeTiers || DEFAULT_TIERS).map((row) => ({
        fromPlace: Number(row.fromPlace || 1),
        toPlace: Number(row.toPlace || 1),
        amountZl: Number(row.amountZl || 0),
      })),
      rulesRu: String(data.settings.rulesRu || ""),
      rulesPl: String(data.settings.rulesPl || ""),
    });
    const legacyUrl = String(data.settings.winnerPhotoUrl || "");
    const legacyFileId = String(data.settings.winnerPhotoFileId || "");
    const photoUrlRu =
      String(data.settings.winnerPhotoUrlRu || "") ||
      (!data.settings.winnerPhotoUrlPl ? legacyUrl : "");
    const photoUrlPl =
      String(data.settings.winnerPhotoUrlPl || "") ||
      (!data.settings.winnerPhotoUrlRu ? legacyUrl : "");
    setMessageDraft({
      ru: String(data.settings.winnerMessageRu || DEFAULT_WINNER_MESSAGE_RU),
      pl: String(data.settings.winnerMessagePl || DEFAULT_WINNER_MESSAGE_PL),
      photoUrlRu,
      photoUrlPl,
      photoFileIdRu:
        String(data.settings.winnerPhotoFileIdRu || "") ||
        (!data.settings.winnerPhotoFileIdPl ? legacyFileId : ""),
      photoFileIdPl:
        String(data.settings.winnerPhotoFileIdPl || "") ||
        (!data.settings.winnerPhotoFileIdRu ? legacyFileId : ""),
    });
  }, [settingsSyncKey]);

  const settingsMutation = useMutation({
    mutationFn: () =>
      crmFetchJson(
        `/crm/giveaway/${encodeURIComponent(selectedMonthKey)}/settings`,
        {
          method: "PATCH",
          body: JSON.stringify(settingsDraft || {}),
        }
      ),
    onSuccess: async () => {
      await invalidate();
      toast({ title: "Настройки розыгрыша сохранены" });
    },
    onError: (error) => {
      toast({
        title: "Не удалось сохранить настройки",
        description: error?.message,
        variant: "destructive",
      });
    },
  });

  const drawMutation = useMutation({
    mutationFn: () =>
      crmFetchJson(
        `/crm/giveaway/${encodeURIComponent(selectedMonthKey)}/draw`,
        {
          method: "POST",
          body: JSON.stringify({ confirmPhrase: drawPhrase }),
        }
      ),
    onSuccess: async () => {
      setDrawPhrase("");
      await invalidate();
      toast({ title: "Розыгрыш проведён" });
    },
    onError: (error) => {
      toast({
        title: "Не удалось провести розыгрыш",
        description: error?.message,
        variant: "destructive",
      });
    },
  });

  const creditMutation = useMutation({
    mutationFn: () =>
      crmFetchJson(
        `/crm/giveaway/${encodeURIComponent(selectedMonthKey)}/credit`,
        {
          method: "POST",
          body: JSON.stringify({ confirmPhrase: creditPhrase }),
        }
      ),
    onSuccess: async (payload) => {
      setCreditPhrase("");
      await invalidate();
      toast({
        title: "Начисление выполнено",
        description: `Зачислено: ${payload?.result?.credited ?? "—"}`,
      });
    },
    onError: (error) => {
      toast({
        title: "Ошибка начисления",
        description: error?.message,
        variant: "destructive",
      });
    },
  });

  const notifyMutation = useMutation({
    mutationFn: () =>
      crmFetchJson(
        `/crm/giveaway/${encodeURIComponent(selectedMonthKey)}/notify`,
        {
          method: "POST",
          body: JSON.stringify({ confirmPhrase: notifyPhrase }),
        }
      ),
    onSuccess: async (payload) => {
      setNotifyPhrase("");
      await invalidate();
      toast({
        title: "Уведомления отправлены",
        description: `Доставлено: ${payload?.result?.sent ?? "—"}`,
      });
    },
    onError: (error) => {
      toast({
        title: "Ошибка отправки",
        description: error?.message,
        variant: "destructive",
      });
    },
  });

  const startMutation = useMutation({
    mutationFn: () =>
      crmFetchJson(
        `/crm/giveaway/${encodeURIComponent(selectedMonthKey)}/start`,
        { method: "POST", body: JSON.stringify({}) }
      ),
    onSuccess: async () => {
      await invalidate();
      toast({ title: "Конкурс этого месяца запущен" });
    },
    onError: (error) => {
      toast({
        title: "Не удалось начать конкурс",
        description: error?.message,
        variant: "destructive",
      });
    },
  });

  const messageMutation = useMutation({
    mutationFn: () =>
      crmFetchJson(
        `/crm/giveaway/${encodeURIComponent(selectedMonthKey)}/settings`,
        {
          method: "PATCH",
          body: JSON.stringify({
            winnerMessageRu: messageDraft?.ru || "",
            winnerMessagePl: messageDraft?.pl || "",
            winnerPhotoUrl:
              messageDraft?.photoUrlRu || messageDraft?.photoUrlPl || "",
            winnerPhotoFileId:
              messageDraft?.photoFileIdRu ||
              messageDraft?.photoFileIdPl ||
              "",
            winnerPhotoUrlRu: messageDraft?.photoUrlRu || "",
            winnerPhotoUrlPl: messageDraft?.photoUrlPl || "",
            winnerPhotoFileIdRu: messageDraft?.photoFileIdRu || "",
            winnerPhotoFileIdPl: messageDraft?.photoFileIdPl || "",
          }),
        }
      ),
    onSuccess: async () => {
      await invalidate();
      toast({ title: "Сообщение победителям сохранено" });
    },
    onError: (error) => {
      toast({
        title: "Не удалось сохранить сообщение",
        description: error?.message,
        variant: "destructive",
      });
    },
  });

  const clearMutation = useMutation({
    mutationFn: (startAfter) =>
      crmFetchJson(
        `/crm/giveaway/${encodeURIComponent(selectedMonthKey)}/clear`,
        {
          method: "POST",
          body: JSON.stringify({
            confirmPhrase: clearPhrase,
            startAfter: Boolean(startAfter),
          }),
        }
      ),
    onSuccess: async (payload) => {
      setClearPhrase("");
      await invalidate();
      const r = payload?.result;
      toast({
        title: "Розыгрыш месяца очищен",
        description: r
          ? `Участников: −${r.participantsRemoved ?? 0}, записей: −${r.entriesRemoved ?? 0}${r.startedAfterClear ? " · конкурс запущен" : ""}`
          : undefined,
      });
    },
    onError: (error) => {
      toast({
        title: "Не удалось очистить",
        description: error?.message,
        variant: "destructive",
      });
    },
  });

  const removeParticipantMutation = useMutation({
    mutationFn: (telegramId) =>
      crmFetchJson(
        `/crm/giveaway/${encodeURIComponent(selectedMonthKey)}/participants/${encodeURIComponent(telegramId)}/remove`,
        { method: "POST", body: JSON.stringify({}) }
      ),
    onSuccess: async () => {
      await invalidate();
      toast({ title: "Участник удалён из розыгрыша" });
    },
    onError: (error) => {
      toast({
        title: "Не удалось удалить участника",
        description:
          error?.message === "WINNER_ALREADY_CREDITED"
            ? "Приз уже начислен. Сначала разберитесь с кэшбеком."
            : error?.message,
        variant: "destructive",
      });
    },
  });

  const uploadWinnerPhoto = async (file) => {
    if (!file) return;
    setPhotoUploading(true);
    try {
      const uploadFile = await compressImageForUpload(file, {
        maxEdge: 1920,
        maxBytes: 2.5 * 1024 * 1024,
        quality: 0.85,
      });
      const formData = new FormData();
      formData.append("file", uploadFile, uploadFile.name || "winner.jpg");
      const data = await crmFetchJson("/crm/push/upload-media", {
        method: "POST",
        body: formData,
      });
      setMessageDraft((current) => {
        const url = String(data?.url || data?.photoPreviewUrl || "");
        const fileId = String(data?.fileId || "");
        if (messageLang === "pl") {
          return {
            ...(current || {}),
            photoUrlPl: url,
            photoFileIdPl: fileId,
          };
        }
        return {
          ...(current || {}),
          photoUrlRu: url,
          photoFileIdRu: fileId,
        };
      });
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

  const status = String(data?.month?.status || "open");
  const winners = data?.winners || [];
  const participants = data?.participants || [];
  const settingsEditable = status === "open";
  const draftWinnerCount = Number(settingsDraft?.winnerCount || 25);
  const draftTiers = settingsDraft?.prizeTiers || DEFAULT_TIERS;
  const draftPrizePool = tiersPrizeSum(draftWinnerCount, draftTiers);
  const tierAnalysis = useMemo(
    () => analyzeGiveawayTiers(draftWinnerCount, draftTiers),
    [draftWinnerCount, draftTiers]
  );

  const filteredParticipants = useMemo(() => {
    const q = participantQuery.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter((row) => {
      const hay = [
        row.telegramId,
        row.username,
        row.firstName,
        row.lastName,
      ]
        .map((v) => String(v || "").toLowerCase())
        .join(" ");
      return hay.includes(q);
    });
  }, [participants, participantQuery]);

  const filteredWinners = useMemo(() => {
    const q = winnerQuery.trim().toLowerCase();
    if (!q) return winners;
    return winners.filter((row) => {
      const hay = [
        row.place,
        row.telegramId,
        row.username,
        row.firstName,
        row.lastName,
        row.winningOrderId,
      ]
        .map((v) => String(v || "").toLowerCase())
        .join(" ");
      return hay.includes(q);
    });
  }, [winners, winnerQuery]);

  const winnersCreditedCount = useMemo(
    () => winners.filter((row) => row.creditedAt).length,
    [winners]
  );
  const winnersNotifiedCount = useMemo(
    () => winners.filter((row) => row.notifiedAt).length,
    [winners]
  );

  const canDraw = status === "open" && (data?.entriesCount ?? 0) > 0;
  const canCredit =
    status === "drawn" ||
    (status === "credited" && winners.some((row) => !row.creditedAt));
  const canNotify =
    (status === "credited" || status === "notified") &&
    winners.some((row) => row.creditedAt && !row.notifiedAt);

  const prizeSum = useMemo(
    () => winners.reduce((s, w) => s + Number(w.amountZl || 0), 0),
    [winners]
  );
  const revenue = data?.revenue;
  const impact = data?.impact;
  const impactByTelegram = useMemo(() => {
    const map = new Map();
    for (const row of impact?.winners || []) {
      map.set(String(row.telegramId || ""), row);
    }
    return map;
  }, [impact]);

  if (!selectedMonthKey) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-[13px] leading-relaxed text-amber-100/90">
          Выберите месяц розыгрыша, чтобы увидеть участников, провести
          розыгрыш и начислить призы. BLIK-заказы не участвуют и не дают
          кэшбэк.
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-[15px] font-semibold text-foreground">
            Розыгрыши по месяцам
          </h2>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[12px] text-muted-foreground hover:text-foreground"
            onClick={() => refetchMonths()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Обновить
          </button>
        </div>

        {monthsLoading ? (
          <p className="text-[12px] text-muted-2">Загрузка…</p>
        ) : !months.length ? (
          <div className="rounded-2xl surface-card p-6 text-[13px] text-muted-2">
            Пока нет месяцев розыгрыша. Они появятся после первого участника
            или открытия страницы в активном месяце.
          </div>
        ) : (
          <div className="grid gap-2">
            {months.map((row) => (
              <button
                key={row.monthKey}
                type="button"
                onClick={() => {
                  setParticipantQuery("");
                  setDetailTab("overview");
                  setSelectedMonthKey(row.monthKey);
                }}
                className="group flex w-full items-center gap-4 rounded-2xl border border-border bg-[hsl(232_26%_6%)] p-4 text-left transition-colors hover:border-[hsl(255_100%_68%/0.35)] hover:bg-[hsl(255_100%_68%/0.06)]"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[hsl(255_100%_68%/0.12)] text-[hsl(255_100%_75%)]">
                  <Users className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold capitalize text-foreground">
                      {formatMonthLabel(row.monthKey)}
                    </span>
                    <span className="text-[11px] text-muted-2">
                      {row.monthKey}
                    </span>
                    <StatusPill status={row.status} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                    <span>
                      Участников:{" "}
                      <b className="text-foreground">
                        {row.participantsCount ?? 0}
                      </b>
                    </span>
                    <span>
                      Покупок:{" "}
                      <b className="text-foreground">
                        {row.entriesCount ?? 0}
                      </b>
                    </span>
                    {(row.winnersCount ?? 0) > 0 ? (
                      <span>
                        Победителей:{" "}
                        <b className="text-foreground">{row.winnersCount}</b>
                      </span>
                    ) : null}
                    {(row.netEarnedZl ?? 0) > 0 ? (
                      <span>
                        Выручка:{" "}
                        <b className="text-foreground">
                          {formatZl(row.netEarnedZl)}
                        </b>
                      </span>
                    ) : null}
                  </div>
                  {row.impactSummary?.headline ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-2">
                      <ImpactBadge
                        preliminary={row.impactSummary.preliminary}
                        final={row.impactSummary.final}
                      />
                      <span className="leading-snug text-muted-foreground">
                        {row.impactSummary.headline}
                      </span>
                    </div>
                  ) : null}
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-2 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setSelectedMonthKey(null)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Все месяцы
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-heading text-[16px] font-semibold capitalize text-foreground">
            {formatMonthLabel(selectedMonthKey)}
          </h2>
          <p className="text-[11px] text-muted-2">{selectedMonthKey}</p>
        </div>
        <StatusPill status={status} />
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[12px]"
          onClick={() => refetchDetail()}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Обновить
        </button>
      </div>

      <div className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-[13px] leading-relaxed text-amber-100/90">
        Участие: 1–25 число, 25-го закрытие около 22:00 Варшава. После
        розыгрыша список победителей в боте 24 часа, затем таймер до 1-го.
        Победители пропускают два следующих отбора. Сначала «Провести
        розыгрыш», «Начислить призы», затем «Отправить победителям».
      </div>

      <div className="rounded-2xl surface-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-semibold">Старт конкурса</h3>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-2">
              {data?.month?.startedAt
                ? `Конкурс запущен вручную: ${formatDateTime(data.month.startedAt)}. Участие открыто, пока месяц в статусе «Приём участников».`
                : "С 1 по 25 число (до 22:00 Варшава 25-го) конкурс идёт по календарю. Кнопка открывает его в любой день этого месяца, не дожидаясь 1-го."}
            </p>
          </div>
          <button
            type="button"
            disabled={
              status !== "open" ||
              Boolean(data?.month?.startedAt) ||
              startMutation.isPending
            }
            onClick={() => {
              if (
                !window.confirm(
                  "Начать конкурс этого месяца сейчас? Участники смогут нажать «Участвовать»."
                )
              ) {
                return;
              }
              startMutation.mutate();
            }}
            className="rounded-lg bg-[hsl(255_100%_68%)] px-4 py-2 text-[12px] font-semibold text-[hsl(232_40%_10%)] disabled:opacity-50"
          >
            {data?.month?.startedAt
              ? "Уже запущен"
              : startMutation.isPending
                ? "…"
                : "Начать конкурс"}
          </button>
        </div>

        <div className="mt-4 border-t border-border/60 pt-4">
          <p className="text-[12px] font-medium text-foreground">
            Очистить розыгрыш месяца
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-2">
            Удалит всех участников, записи о покупках, победителей и сбросит
            старт. Настройки призов и текст победителям останутся. Если призы
            уже начислялись — записи кэшбека за этот месяц тоже снимутся.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="block min-w-[220px] flex-1 text-[11px] text-muted-2">
              Фраза подтверждения
              <input
                className="input-base mt-1 w-full font-mono text-[12px]"
                placeholder="ОЧИСТИТЬ РОЗЫГРЫШ"
                value={clearPhrase}
                onChange={(e) => setClearPhrase(e.target.value)}
                disabled={clearMutation.isPending}
              />
            </label>
            <button
              type="button"
              disabled={
                clearMutation.isPending ||
                clearPhrase.trim() !== "ОЧИСТИТЬ РОЗЫГРЫШ"
              }
              onClick={() => {
                if (
                  !window.confirm(
                    "Очистить весь розыгрыш этого месяца? Данные участников не восстановить."
                  )
                ) {
                  return;
                }
                clearMutation.mutate(false);
              }}
              className="rounded-lg border border-red-400/40 px-4 py-2 text-[12px] text-red-200 hover:bg-red-400/10 disabled:opacity-40"
            >
              {clearMutation.isPending ? "…" : "Очистить"}
            </button>
            <button
              type="button"
              disabled={
                clearMutation.isPending ||
                clearPhrase.trim() !== "ОЧИСТИТЬ РОЗЫГРЫШ"
              }
              onClick={() => {
                if (
                  !window.confirm(
                    "Очистить месяц и сразу запустить конкурс заново?"
                  )
                ) {
                  return;
                }
                clearMutation.mutate(true);
              }}
              className="rounded-lg bg-[hsl(255_100%_68%)] px-4 py-2 text-[12px] font-semibold text-[hsl(232_40%_10%)] disabled:opacity-50"
            >
              {clearMutation.isPending ? "…" : "Очистить и запустить"}
            </button>
          </div>
        </div>
      </div>

      {detailLoading ? (
        <p className="text-[12px] text-muted-2">Загрузка…</p>
      ) : (
        <>
          <div className="inline-flex rounded-xl border border-border bg-[hsl(232_26%_6%)] p-1">
            <button
              type="button"
              onClick={() => setDetailTab("overview")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors",
                detailTab === "overview"
                  ? "bg-[hsl(255_100%_68%/0.16)] text-[hsl(255_100%_78%)]"
                  : "text-muted-2 hover:text-foreground"
              )}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Обзор
            </button>
            <button
              type="button"
              onClick={() => setDetailTab("winners")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors",
                detailTab === "winners"
                  ? "bg-[hsl(255_100%_68%/0.16)] text-[hsl(255_100%_78%)]"
                  : "text-muted-2 hover:text-foreground"
              )}
            >
              <Trophy className="h-3.5 w-3.5" />
              Победители
              {winners.length ? (
                <span className="rounded-full bg-[hsl(255_100%_68%/0.2)] px-1.5 text-[10px] font-semibold tabular-nums text-[hsl(255_100%_78%)]">
                  {winners.length}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => setDetailTab("settings")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors",
                detailTab === "settings"
                  ? "bg-[hsl(255_100%_68%/0.16)] text-[hsl(255_100%_78%)]"
                  : "text-muted-2 hover:text-foreground"
              )}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Настройки
            </button>
          </div>

          {detailTab === "settings" ? (
            <div className="space-y-4">
              {settingsDraft ? (
                <div className="rounded-2xl surface-card space-y-4 p-4">
                  <div>
                    <h3 className="text-[14px] font-semibold">
                      Призы и правила
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-2">
                      Настройка только пока статус месяца —{" "}
                      <strong className="font-medium text-foreground/90">
                        «Приём участников»
                      </strong>
                      . После розыгрыша таблица только для просмотра.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[hsl(214_84%_60%/0.25)] bg-[hsl(214_84%_60%/0.08)] p-3 text-[11px] leading-relaxed text-muted-foreground">
                    <p className="font-medium text-foreground/90">
                      Как читать таблицу
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-4">
                      <li>
                        В конце месяца случайно выбирается{" "}
                        <strong>N победителей</strong> (места 1, 2, 3… N).
                      </li>
                      <li>
                        В каждой строке —{" "}
                        <strong>диапазон мест</strong> и{" "}
                        <strong>сколько zł получит один человек</strong> на
                        своём месте.
                      </li>
                      <li>
                        Пример: места 1–5 по 150 zł → 5 человек × 150 = 750 zł.
                      </li>
                      <li>
                        <strong>Итого к выплате</strong> считается автоматически
                        (сумма по всем местам 1…N). Отдельно «бюджет 2000» не
                        задаётся — только строки таблицы.
                      </li>
                    </ul>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-[12px]">
                      <span className="mb-1 block text-muted-2">
                        Сколько будет победителей (мест 1…N)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        disabled={
                          !settingsEditable || settingsMutation.isPending
                        }
                        value={draftWinnerCount}
                        onChange={(e) => {
                          const nextCount = Math.min(
                            200,
                            Math.max(1, Number(e.target.value || 1))
                          );
                          setSettingsDraft((prev) => {
                            const prevCount = Number(prev?.winnerCount || 25);
                            const tiers = [...(prev?.prizeTiers || [])];
                            if (tiers.length && nextCount > prevCount) {
                              const last = tiers[tiers.length - 1];
                              if (Number(last.toPlace) === prevCount) {
                                tiers[tiers.length - 1] = {
                                  ...last,
                                  toPlace: nextCount,
                                };
                              }
                            }
                            return {
                              ...(prev || {}),
                              winnerCount: nextCount,
                              prizeTiers: tiers,
                            };
                          });
                        }}
                        className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-[13px]"
                      />
                    </label>
                    <div className="rounded-xl border border-border/60 px-3 py-2">
                      <p className="text-[11px] text-muted-2">
                        Итого к выплате ({draftWinnerCount} победителей)
                      </p>
                      <p className="mt-1 text-[16px] font-semibold">
                        {formatZl(draftPrizePool)}
                      </p>
                      {tierAnalysis.ok ? (
                        <p className="mt-1 text-[10px] text-emerald-400/90">
                          Все места 1–{draftWinnerCount} покрыты
                        </p>
                      ) : (
                        <p className="mt-1 text-[10px] text-amber-300/90">
                          Есть пропуски или пересечения — см. ниже
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-foreground/90">
                        Сумма приза по группам мест
                      </span>
                      {settingsEditable ? (
                        <button
                          type="button"
                          className="rounded-lg border border-border px-2.5 py-1 text-[11px] text-[hsl(255_100%_75%)] hover:bg-[hsl(255_100%_68%/0.1)]"
                          onClick={() =>
                            setSettingsDraft((prev) => ({
                              ...(prev || {}),
                              prizeTiers: [
                                ...(prev?.prizeTiers || []),
                                suggestNextPrizeGroup(
                                  prev?.winnerCount,
                                  prev?.prizeTiers
                                ),
                              ],
                            }))
                          }
                        >
                          + добавить группу мест
                        </button>
                      ) : null}
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-border/60">
                      <div className="min-w-[520px]">
                        <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,0.55fr)_minmax(0,0.55fr)_minmax(0,0.7fr)_2rem] gap-2 border-b border-border/60 bg-[hsl(232_26%_8%)] px-2 py-2 text-[10px] font-medium uppercase tracking-wide text-muted-2">
                          <span>Места (с — по)</span>
                          <span>Приз 1 чел.</span>
                          <span className="text-center">Людей</span>
                          <span className="text-right">Сумма</span>
                          <span />
                        </div>
                        {draftTiers.map((tier, index) => (
                          <div
                            key={`tier-${index}`}
                            className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,0.55fr)_minmax(0,0.55fr)_minmax(0,0.7fr)_2rem] items-center gap-2 border-b border-border/40 px-2 py-2 last:border-b-0"
                          >
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={draftWinnerCount}
                                disabled={
                                  !settingsEditable ||
                                  settingsMutation.isPending
                                }
                                value={tier.fromPlace}
                                onChange={(e) => {
                                  const value = Number(e.target.value || 1);
                                  setSettingsDraft((prev) => {
                                    const next = [...(prev?.prizeTiers || [])];
                                    next[index] = {
                                      ...next[index],
                                      fromPlace: value,
                                    };
                                    return { ...(prev || {}), prizeTiers: next };
                                  });
                                }}
                                className="w-14 rounded-lg border border-border bg-transparent px-2 py-1.5 text-[12px]"
                                aria-label="Место с"
                              />
                              <span className="text-[11px] text-muted-2">—</span>
                              <input
                                type="number"
                                min={1}
                                max={draftWinnerCount}
                                disabled={
                                  !settingsEditable ||
                                  settingsMutation.isPending
                                }
                                value={tier.toPlace}
                                onChange={(e) => {
                                  const value = Number(e.target.value || 1);
                                  setSettingsDraft((prev) => {
                                    const next = [...(prev?.prizeTiers || [])];
                                    next[index] = {
                                      ...next[index],
                                      toPlace: value,
                                    };
                                    return { ...(prev || {}), prizeTiers: next };
                                  });
                                }}
                                className="w-14 rounded-lg border border-border bg-transparent px-2 py-1.5 text-[12px]"
                                aria-label="Место по"
                              />
                              <span className="hidden text-[10px] text-muted-2 sm:inline">
                                {formatPlaceRange(
                                  tier.fromPlace,
                                  tier.toPlace
                                )}
                              </span>
                            </div>
                            <input
                              type="number"
                              min={0}
                              step="1"
                              disabled={
                                !settingsEditable || settingsMutation.isPending
                              }
                              value={tier.amountZl}
                              onChange={(e) => {
                                const value = Number(e.target.value || 0);
                                setSettingsDraft((prev) => {
                                  const next = [...(prev?.prizeTiers || [])];
                                  next[index] = {
                                    ...next[index],
                                    amountZl: value,
                                  };
                                  return { ...(prev || {}), prizeTiers: next };
                                });
                              }}
                              className="w-full rounded-lg border border-border bg-transparent px-2 py-1.5 text-[12px]"
                              aria-label="Приз zł"
                            />
                            <p className="text-center text-[12px] tabular-nums text-muted-foreground">
                              {tierPlaceCount(tier)}
                            </p>
                            <p className="text-right text-[12px] font-medium tabular-nums">
                              {formatZl(tierSubtotalZl(tier))}
                            </p>
                            {settingsEditable && draftTiers.length > 1 ? (
                              <button
                                type="button"
                                className="rounded-lg border border-border px-1 text-[11px] text-muted-2 hover:text-foreground"
                                aria-label="Удалить строку"
                                onClick={() =>
                                  setSettingsDraft((prev) => ({
                                    ...(prev || {}),
                                    prizeTiers: (prev?.prizeTiers || []).filter(
                                      (_row, i) => i !== index
                                    ),
                                  }))
                                }
                              >
                                ×
                              </button>
                            ) : (
                              <span />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {tierAnalysis.warnings.length ? (
                      <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-[11px] leading-relaxed text-amber-100/95">
                        <p className="font-medium">Проверьте настройки</p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4">
                          {tierAnalysis.warnings.map((w) => (
                            <li key={w.id}>{w.text}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <p className="text-[10px] leading-relaxed text-muted-2">
                      Шаблон по умолчанию: 25 победителей, 150/100/50 zł →{" "}
                      {formatZl(tiersPrizeSum(25, DEFAULT_TIERS))}. Эти суммы
                      можно менять; клиенты увидят итог в правилах магазина.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border/60 p-3">
                    <p className="mb-2 text-[12px] font-medium">
                      Правила в магазине (опционально)
                    </p>
                    <TelegramMessageEditor
                      lang={rulesLang}
                      onLangChange={setRulesLang}
                      values={{
                        ru: settingsDraft.rulesRu || "",
                        pl: settingsDraft.rulesPl || "",
                      }}
                      onChange={(next) =>
                        setSettingsDraft((prev) => ({
                          ...(prev || {}),
                          rulesRu: next.ru,
                          rulesPl: next.pl,
                        }))
                      }
                      disabled={
                        !settingsEditable || settingsMutation.isPending
                      }
                      rows={5}
                      hint="Пусто = стандартные правила в магазине."
                      showFormatToolbar={false}
                      showPreview={false}
                      formatHint="Заполните RU и PL — клиент увидит язык своего профиля."
                    />
                  </div>

                  {settingsEditable ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={
                          settingsMutation.isPending || !tierAnalysis.ok
                        }
                        onClick={() => {
                          if (!tierAnalysis.ok) {
                            toast({
                              title: "Исправьте таблицу призов",
                              description: tierAnalysis.warnings
                                .map((w) => w.text)
                                .join(" "),
                              variant: "destructive",
                            });
                            return;
                          }
                          settingsMutation.mutate();
                        }}
                        className="rounded-lg bg-[hsl(255_100%_68%)] px-4 py-2 text-[12px] font-semibold text-[hsl(232_40%_10%)] disabled:opacity-50"
                      >
                        {settingsMutation.isPending
                          ? "…"
                          : "Сохранить призы и правила"}
                      </button>
                      <button
                        type="button"
                        disabled={settingsMutation.isPending}
                        onClick={() =>
                          setSettingsDraft({
                            winnerCount: 25,
                            prizeTiers: DEFAULT_TIERS.map((row) => ({
                              ...row,
                            })),
                            rulesRu: "",
                            rulesPl: "",
                          })
                        }
                        className="rounded-lg border border-border px-4 py-2 text-[12px] text-muted-foreground hover:text-foreground"
                      >
                        Шаблон: 25 мест, 2000 zł
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-2">
                      После проведения розыгрыша призы и правила только для
                      просмотра.
                    </p>
                  )}
                </div>
              ) : null}

              {messageDraft ? (
                <div className="rounded-2xl surface-card space-y-3 p-4">
                  <div>
                    <h3 className="text-[14px] font-semibold">
                      Приветственное сообщение победителям
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-2">
                      Уже подставлен стандартный текст. Можно менять для этого
                      месяца. {"{amount}"} → сумма приза. Фото отдельно для RU
                      и PL.
                    </p>
                  </div>

                  <TelegramMessageEditor
                    lang={messageLang}
                    onLangChange={setMessageLang}
                    values={{
                      ru: messageDraft.ru || "",
                      pl: messageDraft.pl || "",
                    }}
                    onChange={(next) =>
                      setMessageDraft((current) => ({
                        ...(current || {}),
                        ru: next.ru,
                        pl: next.pl,
                      }))
                    }
                    disabled={messageMutation.isPending}
                    rows={5}
                    hint="Сообщение победителям в Telegram после начисления приза."
                    previewTransform={(text) =>
                      String(text || "").replaceAll("{amount}", "150")
                    }
                    showPhoto
                    photoUrl={
                      (messageLang === "pl"
                        ? messageDraft.photoUrlPl
                        : messageDraft.photoUrlRu) || ""
                    }
                    defaultPhotoUrl={defaultWinnerBannerUrl(messageLang)}
                    photoUploading={photoUploading}
                    photoHint={`Своё фото для ${
                      messageLang === "pl" ? "PL" : "RU"
                    }. У другого языка — своё или стандартный баннер.`}
                    onPhotoFile={uploadWinnerPhoto}
                    onClearPhoto={() =>
                      setMessageDraft((current) =>
                        messageLang === "pl"
                          ? {
                              ...(current || {}),
                              photoUrlPl: "",
                              photoFileIdPl: "",
                            }
                          : {
                              ...(current || {}),
                              photoUrlRu: "",
                              photoFileIdRu: "",
                            }
                      )
                    }
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={messageMutation.isPending}
                      onClick={() => messageMutation.mutate()}
                      className="rounded-lg bg-[hsl(255_100%_68%)] px-4 py-2 text-[12px] font-semibold text-[hsl(232_40%_10%)] disabled:opacity-50"
                    >
                      {messageMutation.isPending
                        ? "…"
                        : "Сохранить сообщение"}
                    </button>
                    <button
                      type="button"
                      disabled={messageMutation.isPending}
                      onClick={() =>
                        setMessageDraft((current) => ({
                          ...(current || {}),
                          ru: DEFAULT_WINNER_MESSAGE_RU,
                          pl: DEFAULT_WINNER_MESSAGE_PL,
                        }))
                      }
                      className="rounded-lg border border-border px-4 py-2 text-[12px] text-muted-foreground hover:text-foreground"
                    >
                      Вернуть стандартный текст
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {detailTab === "overview" ? (
            <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Участников" value={data?.participantsCount ?? 0} />
            <Metric label="Записей (покупок)" value={data?.entriesCount ?? 0} />
            <Metric
              label="Сумма призов"
              value={`${prizeSum || data?.prizePreview || draftPrizePool || 0} zł`}
            />
            <Metric
              label="Розыгрыш"
              value={formatDateTime(data?.month?.drawnAt)}
              small
            />
          </div>

          <ImpactSummaryCard impact={impact} />

          <div className="rounded-2xl surface-card p-4">
            <h3 className="text-[14px] font-semibold">
              Выручка по заказам розыгрыша
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-2">
              Уникальные реальные заказы из записей участников (тестовые
              записи не считаются). Нетто — сумма к оплате после промокода и
              списанного кэшбека (
              <code className="text-[10px]">cashbackRemainingToPayZl</code>
              ).
              {data?.revenueFixedAtDraw ? (
                <span className="mt-1 block text-amber-200/90">
                  Зафиксировано на момент розыгрыша.
                </span>
              ) : null}
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Metric label="Заказов" value={revenue?.ordersCount ?? 0} />
              <Metric label="Брутто (total)" value={formatZl(revenue?.grossTotalZl)} />
              <Metric label="Промокоды" value={`− ${formatZl(revenue?.promoDiscountZl)}`} />
              <Metric
                label="Кэшбек в оплате"
                value={`− ${formatZl(revenue?.cashbackAppliedZl)}`}
              />
              <Metric
                label="Итого заработано"
                value={formatZl(revenue?.netEarnedZl)}
              />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <ActionCard
              title="1. Провести розыгрыш"
              disabled={!canDraw || drawMutation.isPending}
              hint='Фраза «ПРОВЕСТИ РОЗЫГРЫШ»'
              phrase={drawPhrase}
              onPhraseChange={setDrawPhrase}
              onSubmit={() => {
                if (
                  !window.confirm(
                    "Провести розыгрыш сейчас? Действие необратимо для этого месяца."
                  )
                ) {
                  return;
                }
                drawMutation.mutate();
              }}
              buttonLabel={drawMutation.isPending ? "…" : "Провести"}
            />
            <ActionCard
              title="2. Начислить призы"
              disabled={!canCredit || creditMutation.isPending}
              hint='Фраза «НАЧИСЛИТЬ ПРИЗЫ»'
              phrase={creditPhrase}
              onPhraseChange={setCreditPhrase}
              onSubmit={() => {
                if (
                  !window.confirm(
                    "Начислить кэшбек всем победителям этого месяца?"
                  )
                ) {
                  return;
                }
                creditMutation.mutate();
              }}
              buttonLabel={creditMutation.isPending ? "…" : "Начислить"}
            />
            <ActionCard
              title="3. Отправить победителям"
              disabled={!canNotify || notifyMutation.isPending}
              hint='Фраза «ОТПРАВИТЬ ПОБЕДИТЕЛЯМ»'
              phrase={notifyPhrase}
              onPhraseChange={setNotifyPhrase}
              onSubmit={() => {
                if (
                  !window.confirm(
                    "Отправить персональные сообщения всем победителям в Telegram?"
                  )
                ) {
                  return;
                }
                notifyMutation.mutate();
              }}
              buttonLabel={notifyMutation.isPending ? "…" : "Отправить"}
            />
          </div>

          <div className="rounded-2xl surface-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[14px] font-semibold">
                Участники ({participants.length})
              </h3>
              <input
                className="input-base max-w-xs text-[12px]"
                placeholder="Поиск: id, @username, имя"
                value={participantQuery}
                onChange={(e) => setParticipantQuery(e.target.value)}
              />
            </div>
            {!participants.length ? (
              <p className="mt-3 text-[12px] text-muted-2">
                Пока нет участников с заказами в розыгрыше (нужно ≥1
                покупка после «Участвовать»).
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="text-muted-2">
                      <th className="py-1 pr-3">Клиент</th>
                      <th className="py-1 pr-3">Telegram ID</th>
                      <th className="py-1 pr-3">Покупок</th>
                      <th className="py-1 pr-3">Выручка</th>
                      <th className="py-1 pr-3">Вступил</th>
                      <th className="py-1"> </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredParticipants.map((row) => (
                      <tr
                        key={row.telegramId}
                        className="border-t border-border/60"
                      >
                        <td className="py-2 pr-3">
                          {row.username
                            ? `@${row.username}`
                            : [row.firstName, row.lastName]
                                .filter(Boolean)
                                .join(" ") || "—"}
                          <div className="font-mono text-[10px] text-muted-2">
                            {row.telegramId}
                          </div>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px]">
                          {row.telegramId}
                        </td>
                        <td className="py-2 pr-3">
                          <span className="font-semibold">
                            {row.entriesCount ?? 0}
                          </span>
                          {(row.testEntriesCount ?? 0) > 0 ? (
                            <span className="ml-1 text-[10px] text-amber-200/80">
                              ({row.testEntriesCount} тест)
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3 font-medium">
                          {formatZl(row.netEarnedZl)}
                          {(row.ordersCount ?? 0) > 0 ? (
                            <span className="ml-1 text-[10px] font-normal text-muted-2">
                              ({row.ordersCount} зак.)
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3 text-muted-foreground">
                          {formatDateTime(row.joinedAt)}
                          {row.testSeed ? (
                            <span className="ml-1 text-amber-200/80">тест</span>
                          ) : null}
                        </td>
                        <td className="py-2">
                          <button
                            type="button"
                            className="text-[11px] text-red-300 hover:underline disabled:opacity-40"
                            disabled={removeParticipantMutation.isPending}
                            onClick={() => {
                              const label = row.username
                                ? `@${row.username}`
                                : row.telegramId;
                              if (
                                !window.confirm(
                                  `Удалить ${label} из розыгрыша? Его покупки тоже уберутся.`
                                )
                              ) {
                                return;
                              }
                              removeParticipantMutation.mutate(row.telegramId);
                            }}
                          >
                            Удалить
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredParticipants.length === 0 ? (
                  <p className="mt-2 text-[12px] text-muted-2">
                    Ничего не найдено по запросу.
                  </p>
                ) : null}
              </div>
            )}
          </div>

          {winners.length ? (
            <div className="rounded-2xl surface-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-muted-2">
                  Список победителей — на вкладке{" "}
                  <button
                    type="button"
                    className="font-medium text-[hsl(255_100%_75%)] hover:underline"
                    onClick={() => setDetailTab("winners")}
                  >
                    «Победители»
                  </button>
                  .
                </p>
                <button
                  type="button"
                  className="rounded-lg border border-border px-3 py-1.5 text-[11px] text-foreground hover:bg-[hsl(232_26%_10%)]"
                  onClick={() => setDetailTab("winners")}
                >
                  Открыть {winners.length} победителей
                </button>
              </div>
            </div>
          ) : null}
            </>
          ) : null}

          {detailTab === "winners" ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Metric label="Победителей" value={winners.length} />
                <Metric
                  label="Призы начислены"
                  value={`${winnersCreditedCount} / ${winners.length || "—"}`}
                />
                <Metric
                  label="Уведомления в Telegram"
                  value={`${winnersNotifiedCount} / ${winners.length || "—"}`}
                />
                <Metric
                  label="Сумма призов"
                  value={formatZl(prizeSum || draftPrizePool || 0)}
                />
              </div>

              <ImpactSummaryCard impact={impact} />

              <div className="rounded-2xl surface-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-[14px] font-semibold">Победители</h3>
                    <p className="mt-0.5 text-[11px] text-muted-2">
                      До / после — заказы и касса за одинаковое число дней.
                      Приз: начислено → списано → остаток.
                    </p>
                  </div>
                  <input
                    className="input-base max-w-xs text-[12px]"
                    placeholder="Поиск: место, id, @username"
                    value={winnerQuery}
                    onChange={(e) => setWinnerQuery(e.target.value)}
                  />
                </div>
                {!winners.length ? (
                  <p className="mt-3 text-[12px] leading-relaxed text-muted-2">
                    Список появится после шага «Провести розыгрыш». Сначала
                    закройте приём участников и убедитесь, что в розыгрыше
                    только завершённые заказы.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[1040px] text-left text-[12px]">
                      <thead>
                        <tr className="text-muted-2">
                          <th className="py-1 pr-3">Место</th>
                          <th className="py-1 pr-3">Клиент</th>
                          <th className="py-1 pr-3">60 дн. до</th>
                          <th className="py-1 pr-3">До</th>
                          <th className="py-1 pr-3">После</th>
                          <th className="py-1 pr-3">Δ касса</th>
                          <th className="py-1 pr-3">Приз</th>
                          <th className="py-1 pr-3">Начислено</th>
                          <th className="py-1">Уведомл.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredWinners.map((row) => {
                          const stats = impactByTelegram.get(
                            String(row.telegramId || "")
                          );
                          const preDraw60 = stats?.preDraw60;
                          const before = stats?.before;
                          const after = stats?.after;
                          const prize = stats?.prize;
                          return (
                          <tr
                            key={row.place}
                            className="border-t border-border/60 align-top"
                          >
                            <td className="py-2 pr-3 font-semibold">
                              {row.place}
                            </td>
                            <td className="py-2 pr-3">
                              <div>{formatClientLabel(row)}</div>
                              <div className="font-mono text-[10px] text-muted-2">
                                {row.telegramId}
                              </div>
                              {stats?.shortHistory ? (
                                <div className="mt-0.5 text-[10px] text-amber-200/80">
                                  короткая история
                                </div>
                              ) : null}
                              {stats?.comparable ? (
                                <div className="mt-0.5 text-[10px] text-emerald-200/80">
                                  в сравнении кассы
                                </div>
                              ) : null}
                            </td>
                            <td className="py-2 pr-3">
                              {preDraw60 ? (
                                <>
                                  <div className="font-semibold">
                                    {preDraw60.ordersCount} зак.
                                  </div>
                                  <div className="text-muted-foreground">
                                    {formatZl(preDraw60.netEarnedZl)}
                                  </div>
                                  <div className="text-[10px] text-muted-2">
                                    ср. {formatZl(preDraw60.avgCheckZl)}
                                  </div>
                                </>
                              ) : (
                                <span className="text-muted-2">—</span>
                              )}
                            </td>
                            <td className="py-2 pr-3">
                              {before ? (
                                <>
                                  <div className="font-semibold">
                                    {before.ordersCount} зак.
                                  </div>
                                  <div className="text-muted-foreground">
                                    {formatZl(before.netEarnedZl)}
                                  </div>
                                  <div className="text-[10px] text-muted-2">
                                    ср. {formatZl(before.avgCheckZl)}
                                  </div>
                                </>
                              ) : (
                                <span className="text-muted-2">—</span>
                              )}
                            </td>
                            <td className="py-2 pr-3">
                              {after ? (
                                <>
                                  <div className="font-semibold">
                                    {after.ordersCount} зак.
                                  </div>
                                  <div className="text-muted-foreground">
                                    {formatZl(after.netEarnedZl)}
                                  </div>
                                  <div className="text-[10px] text-muted-2">
                                    ср. {formatZl(after.avgCheckZl)}
                                  </div>
                                </>
                              ) : (
                                <span className="text-muted-2">—</span>
                              )}
                            </td>
                            <td className="py-2 pr-3">
                              {stats ? (
                                <span
                                  className={
                                    Number(stats.deltaNetZl || 0) > 0
                                      ? "text-emerald-300"
                                      : Number(stats.deltaNetZl || 0) < 0
                                        ? "text-red-300"
                                        : "text-muted-foreground"
                                  }
                                >
                                  {Number(stats.deltaNetZl || 0) > 0 ? "+" : ""}
                                  {formatZl(stats.deltaNetZl)}
                                </span>
                              ) : (
                                <span className="text-muted-2">—</span>
                              )}
                            </td>
                            <td className="py-2 pr-3">
                              <div className="font-medium">
                                {formatZl(row.amountZl)}
                              </div>
                              {prize ? (
                                <div className="mt-0.5 space-y-0.5 text-[10px] text-muted-2">
                                  <div>
                                    списано {formatZl(prize.spentZl)} (
                                    {formatPct(prize.spentPct)})
                                  </div>
                                  <div>
                                    остаток {formatZl(prize.remainingZl)} (
                                    {formatPct(prize.remainingPct)})
                                  </div>
                                  {Number(prize.burnedZl || 0) > 0 ? (
                                    <div>сгорело {formatZl(prize.burnedZl)}</div>
                                  ) : null}
                                </div>
                              ) : null}
                            </td>
                            <td className="py-2 pr-3">
                              {row.creditedAt ? (
                                <span
                                  className="text-emerald-400/90"
                                  title={formatDateTime(row.creditedAt)}
                                >
                                  ✓
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="py-2">
                              {row.notifiedAt ? (
                                <span
                                  className="text-emerald-400/90"
                                  title={formatDateTime(row.notifiedAt)}
                                >
                                  ✓
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {filteredWinners.length === 0 ? (
                      <p className="mt-2 text-[12px] text-muted-2">
                        Ничего не найдено по запросу.
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function Metric({ label, value, small }) {
  return (
    <div className="rounded-xl border border-border bg-[hsl(232_26%_7%)] p-3">
      <div className="text-[11px] text-muted-2">{label}</div>
      <div
        className={cn(
          "mt-1 font-semibold",
          small ? "text-[12px] text-muted-foreground" : "text-[18px]"
        )}
      >
        {value}
      </div>
    </div>
  );
}

function ActionCard({
  title,
  hint,
  phrase,
  onPhraseChange,
  onSubmit,
  buttonLabel,
  disabled,
}) {
  return (
    <div className="rounded-2xl surface-card p-4">
      <h3 className="text-[13px] font-semibold">{title}</h3>
      <p className="mt-1 text-[11px] text-muted-2">{hint}</p>
      <input
        className="input-base mt-3"
        value={phrase}
        onChange={(e) => onPhraseChange(e.target.value)}
        placeholder={hint}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={onSubmit}
        className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-lg bg-gradient-to-r from-[hsl(255_100%_68%)] to-[hsl(280_90%_60%)] text-[12px] font-medium text-white disabled:opacity-40"
      >
        {buttonLabel}
      </button>
    </div>
  );
}
