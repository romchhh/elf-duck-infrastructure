import React, { useMemo, useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Plus, Search, RefreshCw } from "lucide-react";
import { teggerClient } from "@/api/teggerClient";
import PageHeader from "@/components/PageHeader";
import StatusBadge from "@/components/StatusBadge";
import BrandButton from "@/components/BrandButton";
import AddAccountDialog from "@/components/AddAccountDialog";
import { cn } from "@/lib/utils";

const FILTERS = [
  { id: "all", label: "Все" },
  { id: "active", label: "Активные" },
  { id: "missing", label: "Без сессии" },
  { id: "other", label: "Другие" },
];

function accountBucket(account) {
  if (account.status === "Активен") return "active";
  if (account.status === "Сессия отсутствует" || account.session === false) return "missing";
  return "other";
}

export default function Accounts() {
  const [accounts, setAccounts] = useState([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [branding, setBranding] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      teggerClient.accounts.list()
        .then((rows) => { if (active) { setAccounts(rows); setError(""); } })
        .catch((err) => { if (active) setError(err.message || "Не удалось загрузить аккаунты"); })
        .finally(() => { if (active) setLoading(false); });
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  const syncAccounts = async () => {
    if (syncing) return;
    setSyncing(true);
    setError("");
    setSyncMessage("");
    try {
      const result = await teggerClient.accounts.sync();
      setAccounts(result.accounts);
      const ok = result.results.filter((item) => item.status === "Активен").length;
      setSyncMessage(`Проверено ${result.results.length} аккаунтов, активных: ${ok}.`);
    } catch (err) {
      setError(err.message || "Не удалось синхронизировать аккаунты");
    } finally {
      setSyncing(false);
    }
  };

  const brandElfduck = async () => {
    if (branding) return;
    setBranding(true);
    setError("");
    setSyncMessage("");
    try {
      const result = await teggerClient.accounts.applyElfduckProfile();
      if (result.accounts) setAccounts(result.accounts);
      setSyncMessage("Оформлення ELF DUCK запущено у фоні. Список оновиться сам.");
      window.setTimeout(() => {
        teggerClient.accounts.list().then(setAccounts).catch(() => {});
      }, 4000);
    } catch (err) {
      setError(err.message || "Не вдалося оформити акаунти");
    } finally {
      setBranding(false);
    }
  };

  const counts = useMemo(() => {
    const next = { all: accounts.length, active: 0, missing: 0, other: 0 };
    for (const account of accounts) next[accountBucket(account)] += 1;
    return next;
  }, [accounts]);

  const filtered = accounts.filter((account) => {
    const query = search.toLowerCase();
    const matchesQuery =
      (account.name || "").toLowerCase().includes(query) ||
      (account.telegram || "").toLowerCase().includes(query);
    const matchesFilter = filter === "all" || accountBucket(account) === filter;
    return matchesQuery && matchesFilter;
  });

  return (
    <div>
      <AddAccountDialog open={addOpen} onClose={() => setAddOpen(false)} onCreated={() => {
        setAddOpen(false);
        teggerClient.accounts.list().then(setAccounts).catch((err) => setError(err.message));
      }} />
      <PageHeader title="Аккаунты" subtitle={`${accounts.length} сендеров`}>
        <BrandButton variant="secondary" disabled={branding || loading} onClick={brandElfduck}>
          {branding ? "Оформлення…" : "Профіль ELF DUCK"}
        </BrandButton>
        <BrandButton variant="secondary" disabled={syncing || loading} onClick={syncAccounts}>
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Синхронизация…" : "Синхронизировать"}
        </BrandButton>
        <BrandButton variant="primary" onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" /> Добавить аккаунт
        </BrandButton>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Всего" value={counts.all} />
        <Stat label="Активные" value={counts.active} tone="ok" />
        <Stat label="Без сессии" value={counts.missing} tone="warn" />
        <Stat label="Другие" value={counts.other} />
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по имени или username"
            className="h-10 w-full rounded-xl border border-input bg-card pl-9 pr-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={cn(
                "h-8 rounded-full px-3 text-xs font-medium transition-colors",
                filter === item.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground ring-1 ring-border hover:text-foreground"
              )}
            >
              {item.label}
              <span className="ml-1.5 tabular-nums opacity-70">{counts[item.id]}</span>
            </button>
          ))}
        </div>
      </div>

      {syncMessage && (
        <div role="status" className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-200">
          {syncMessage}
        </div>
      )}
      {error && (
        <div role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {loading && <div className="mb-4 text-sm text-muted-foreground">Загрузка аккаунтов...</div>}

      {!loading && !error && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <table className="hidden w-full text-sm md:table">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <Th>Аккаунт</Th>
                <Th>Статус</Th>
                <Th>Сегодня</Th>
                <Th>Конфигурация</Th>
                <Th className="text-right"> </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((account) => (
                <tr key={account.id} className="hover:bg-primary/5">
                  <Td>
                    <Link to={`/accounts/${encodeURIComponent(account.id)}`} className="flex items-center gap-3">
                      <Avatar name={account.name} />
                      <span>
                        <span className="block font-medium text-foreground">{account.name}</span>
                        <span className="block text-xs text-muted-foreground">{account.telegram || "—"}</span>
                      </span>
                    </Link>
                  </Td>
                  <Td><StatusBadge status={account.status} dot /></Td>
                  <Td>
                    <DailyUsage count={account.dailyCount} limit={account.dailyLimit} />
                  </Td>
                  <Td>
                    <ConfigFlags account={account} />
                  </Td>
                  <Td className="text-right">
                    <Link
                      to={`/accounts/${encodeURIComponent(account.id)}`}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Открыть
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="divide-y divide-border md:hidden">
            {filtered.map((account) => (
              <Link
                key={account.id}
                to={`/accounts/${encodeURIComponent(account.id)}`}
                className="block p-4 hover:bg-muted/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={account.name} />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{account.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{account.telegram || "—"}</div>
                    </div>
                  </div>
                  <StatusBadge status={account.status} dot />
                </div>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <DailyUsage count={account.dailyCount} limit={account.dailyLimit} />
                  <ConfigFlags account={account} />
                </div>
              </Link>
            ))}
          </div>

          {filtered.length === 0 && (
            <div className="p-8 text-center text-sm text-muted-foreground">Аккаунты не найдены</div>
          )}
        </div>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        Session, Proxy и Story показывают локальную конфигурацию, а не результат проверки Telegram.
      </p>
    </div>
  );
}

function Th({ children, className }) {
  return (
    <th className={cn("px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground", className)}>
      {children}
    </th>
  );
}

function Td({ children, className }) {
  return <td className={cn("px-4 py-3 align-middle", className)}>{children}</td>;
}

function Avatar({ name }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-sm font-semibold text-primary ring-1 ring-primary/20">
      {(name || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn(
        "mt-1 text-xl font-semibold tabular-nums",
        tone === "ok" && "text-emerald-300",
        tone === "warn" && "text-amber-200"
      )}>
        {value}
      </div>
    </div>
  );
}

function DailyUsage({ count, limit }) {
  const used = Number(count ?? 0);
  const max = Number(limit ?? 0);
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  return (
    <div className="min-w-[88px]">
      <div className="text-xs tabular-nums text-muted-foreground">
        {used} / {limit ?? "—"}
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary/80" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ConfigFlags({ account }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <Flag label="Session" ok={account.session} />
      <Flag label="Proxy" ok={account.proxy} />
      <Flag label="Story" ok={account.story} />
    </div>
  );
}

function Flag({ label, ok }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide",
        ok
          ? "bg-emerald-500/15 text-emerald-300"
          : "bg-white/5 text-muted-foreground"
      )}
    >
      {label}
    </span>
  );
}
