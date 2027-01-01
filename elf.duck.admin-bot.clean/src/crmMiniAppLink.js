import { api } from "./api.js";
import { CRM_WEB_URL } from "./config.js";

export async function buildCrmMiniAppUrl(telegramId) {
  if (!CRM_WEB_URL) return "";
  const id = String(telegramId || "").trim();
  if (!id) return "";

  const data = await api("/crm/auth/miniapp-ticket", {
    method: "POST",
    body: JSON.stringify({ telegramId: id }),
  });

  const ticket = String(data?.ticket || "").trim();
  if (!ticket) {
    throw new Error("CRM ticket missing");
  }

  const url = new URL(CRM_WEB_URL);
  url.searchParams.set("crm_ticket", ticket);
  return url.toString();
}
