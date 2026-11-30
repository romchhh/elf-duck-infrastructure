"""ЛС-розсилка: бот кладёт шаблоны RU/PL в чат; аккаунты пересылают из чата."""

from __future__ import annotations

import asyncio
import os
import random
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable

from telethon.errors import (
    FloodWaitError,
    UserIsBlockedError,
    UsernameInvalidError,
    UsernameNotOccupiedError,
)

from src.mailing_relay import (
    bot_get_me,
    create_sender_invite,
    post_locale_templates,
    template_bot_token,
    template_relay_chat_id,
)
from config import MAX_CONCURRENT_SENDERS
from src.telegram_client import create_client
from src.sender_lock import sender_lock
from src.user_language import DEFAULT_LANGUAGE, languages_for_entities, usernames_by_telegram_ids


class MailingStopped(Exception):
    pass


async def _wait(seconds: float, cancel_event: asyncio.Event | None) -> None:
    if cancel_event is not None and cancel_event.is_set():
        raise MailingStopped()
    delay = max(0.0, float(seconds))
    if delay == 0:
        return
    if cancel_event is None:
        await asyncio.sleep(delay)
        return
    try:
        await asyncio.wait_for(cancel_event.wait(), timeout=delay)
    except asyncio.TimeoutError:
        return
    raise MailingStopped()


def _target_label(row: dict) -> str:
    if row.get("kind") == "id":
        return str(row.get("value") or "")
    return "@" + str(row.get("value") or "").lstrip("@")


def _skipable_resolve(exc: BaseException) -> bool:
    if isinstance(exc, (UsernameNotOccupiedError, UsernameInvalidError, ValueError)):
        return True
    if isinstance(exc, FloodWaitError):
        return False
    msg = str(exc)
    lower = msg.lower()
    if "No user has" in msg or "nobody is using this username" in lower:
        return True
    if "could not find the input entity" in lower:
        return True
    if "invalid object id" in lower or "peer id invalid" in lower:
        return True
    if "chat write forbidden" in lower or "can't write" in lower:
        return False
    return False


def _normalize_bot_chat_id(raw: str) -> int:
    """Bot API id супергруппы: -100XXXXXXXXXX."""
    s = str(raw or "").strip()
    if re.fullmatch(r"-100\d+", s):
        return int(s)
    if re.fullmatch(r"-\d+", s):
        return int(s)
    if re.fullmatch(r"\d+", s):
        return int(f"-100{s}")
    raise ValueError(f"Некорректный chat id: {raw!r}")


def _channel_id_variants(marked: int) -> set[int]:
    """Все распространённые представления одного и того же чата."""
    out = {int(marked)}
    s = str(abs(marked))
    if s.startswith("100") and len(s) > 3:
        tail = int(s[3:])
        out.add(tail)
        out.add(int(f"-100{tail}"))
    return out


async def _resolve_relay_chat(client, chat_id: str):
    """Peer чата шаблонов: только если сендер участник (есть в диалогах)."""
    marked = _normalize_bot_chat_id(chat_id)
    variants = _channel_id_variants(marked)
    username = str(os.environ.get("COMPLAINTS_CHAT_USERNAME") or "").strip().lstrip("@")
    if username:
        try:
            entity = await client.get_entity(username)
            return await client.get_input_entity(entity)
        except Exception:
            pass
    last_err: BaseException | None = None
    s_abs = str(abs(marked))
    tail = int(s_abs[3:]) if s_abs.startswith("100") and len(s_abs) > 3 else abs(marked)
    private_link = f"https://t.me/c/{tail}/1" if tail else ""
    tries = [marked, chat_id.strip()]
    if private_link:
        tries.append(private_link)
    for value in tries:
        try:
            entity = await asyncio.wait_for(client.get_entity(value), timeout=12)
            return await client.get_input_entity(entity)
        except Exception as exc:
            last_err = exc
    try:
        dialogs = await asyncio.wait_for(client.get_dialogs(limit=80), timeout=20)
    except Exception as exc:
        dialogs = []
        last_err = exc
    for dialog in dialogs:
        if int(dialog.id) in variants:
            return dialog.input_entity
        ent = dialog.entity
        eid = getattr(ent, "id", None)
        if eid is not None and int(eid) in variants:
            return await client.get_input_entity(ent)
    detail = str(last_err or "нет в списке чатов")
    raise ValueError(
        "Сендер не видит чат шаблонов "
        f"({chat_id}). Добавь аккаунт в группу оценок/жалоб, "
        "открой её в Telegram с этого аккаунта (чтобы peer попал в кэш) и запусти снова. "
        f"({detail[:120]})"
    )


async def _resolve_target(client, row: dict):
    kind = str(row.get("kind") or "username")
    if kind == "id":
        raise ValueError("Немає @username, акаунт не може написати за одним id")
    username = str(row.get("value") or "").strip().lstrip("@")
    return await asyncio.wait_for(client.get_entity(username), timeout=15)


async def _ensure_sender_in_relay(client, chat_id: str, invite_link: str):
    """Якщо сендера немає в групі шаблонів — вступає за інвайтом бота."""
    try:
        return await _resolve_relay_chat(client, chat_id)
    except ValueError:
        pass
    code = str(invite_link or "").strip().split("+")[-1].split("?")[0].strip("/")
    if code.startswith("joinchat/"):
        code = code.split("/", 1)[-1]
    if not code:
        raise ValueError("Нет ссылки, чтобы добавить сендера в чат шаблонов")
    from telethon.errors import UserAlreadyParticipantError
    from telethon.tl.functions.messages import ImportChatInviteRequest

    try:
        updates = await asyncio.wait_for(client(ImportChatInviteRequest(code)), timeout=20)
    except UserAlreadyParticipantError:
        updates = None
    marked = _normalize_bot_chat_id(chat_id)
    variants = _channel_id_variants(marked)
    for chat in getattr(updates, "chats", None) or []:
        chat_peer = getattr(chat, "id", None)
        if chat_peer is not None and int(chat_peer) in variants:
            return await client.get_input_entity(chat)
    return await _resolve_relay_chat(client, chat_id)


async def publish_mailing(
    *,
    targets: list[dict],
    sender_ids: list[str],
    photo_path_ru: str | Path,
    photo_path_pl: str | Path | None,
    caption_ru: str,
    caption_pl: str,
    button_url: str,
    button_text_ru: str,
    button_text_pl: str,
    start_param: str = "",
    default_language: str = DEFAULT_LANGUAGE,
    interval_min: int = 3,
    interval_max: int = 8,
    on_progress: Callable[[dict], Awaitable[None]] | None = None,
    cancel_event: asyncio.Event | None = None,
) -> dict[str, Any]:
    path_ru = Path(photo_path_ru)
    path_pl = Path(photo_path_pl) if photo_path_pl else path_ru
    if not path_ru.is_file():
        raise FileNotFoundError(f"Фото (RU) не найдено: {path_ru}")

    state = {
        "phase": "relay",
        "total": len(targets),
        "sent": [],
        "failed": [],
        "current": None,
        "pending": len(targets),
        "waitUntil": None,
        "relayChatId": None,
    }

    async def emit(**patch) -> None:
        state.update(patch)
        if on_progress is not None:
            await on_progress(dict(state))

    await emit()

    token = await asyncio.to_thread(template_bot_token)
    chat_id = await asyncio.to_thread(template_relay_chat_id)
    me = await asyncio.to_thread(bot_get_me, token)
    bot_username = str(me.get("username") or "").strip()

    relay: dict[str, int] = {}
    failed: list[dict] = []

    await _wait(0, cancel_event)
    try:
        relay = await asyncio.to_thread(
            post_locale_templates,
            token=token,
            chat_id=chat_id,
            photo_ru=path_ru,
            photo_pl=path_pl,
            caption_ru=caption_ru,
            caption_pl=caption_pl,
            button_url=button_url,
            button_text_ru=button_text_ru,
            button_text_pl=button_text_pl,
            start_param=start_param,
        )
        await emit(relayChatId=str(chat_id), phase="ready")
    except Exception as exc:
        failed.append(
            {
                "username": "relay",
                "error": f"Бот → чат {chat_id}: {type(exc).__name__}: {str(exc)[:160]}",
            }
        )
        await emit(failed=list(failed), phase="done", pending=0)
        return {
            "sent": [],
            "failed": failed,
            "relay": relay,
            "relayChatId": str(chat_id),
            "botUsername": bot_username,
        }

    ordered_senders: list[str] = []
    for raw_sender in sender_ids:
        sender = str(raw_sender or "").strip()
        if sender and sender not in ordered_senders:
            ordered_senders.append(sender)
    if not ordered_senders:
        failed.append({"username": "senders", "error": "Немає акаунтів для розсилки"})
        await emit(failed=list(failed), phase="done", pending=0)
        return {
            "sent": [],
            "failed": failed,
            "relay": relay,
            "relayChatId": str(chat_id),
            "botUsername": bot_username,
            "senders": [],
        }

    invite_link = ""
    try:
        invite_link = await asyncio.to_thread(create_sender_invite, token, str(chat_id))
    except Exception as exc:
        failed.append(
            {
                "username": "invite",
                "error": (
                    "Бот не смог выдать ссылку в чат шаблонов "
                    f"({chat_id}). Добавь @{bot_username or 'бота'} админом с правом приглашать. "
                    f"{type(exc).__name__}: {str(exc)[:120]}"
                ),
            }
        )
        await emit(failed=list(failed), phase="done", pending=0)
        return {
            "sent": [],
            "failed": failed,
            "relay": relay,
            "relayChatId": str(chat_id),
            "botUsername": bot_username,
        }

    sent: list[str] = []
    # Лише акаунти: 3 повідомлення з короткою паузою, потім довша перерва.
    burst_size = 3
    progress_lock = asyncio.Lock()
    joined: list[str] = []
    account_errors: list[dict] = []
    sem = asyncio.Semaphore(max(1, int(MAX_CONCURRENT_SENDERS or 3)))

    def _pending() -> int:
        return max(0, len(targets) - len(sent) - len(failed))

    async def emit_safe(**patch) -> None:
        async with progress_lock:
            await emit(**patch)

    async def fail_row(name: str, error: str) -> None:
        async with progress_lock:
            failed.append({"username": name, "error": str(error)[:220]})
            await emit(failed=list(failed), sent=list(sent), pending=_pending())

    def _store_name(row: dict) -> str:
        if row.get("kind") == "id":
            return str(row.get("value") or "")
        return str(row.get("value") or "").lstrip("@")

    async def deliver_rows(sender_id: str, rows: list[dict]) -> list[dict]:
        """Рядки, які акаунт не взяв: їх забере інший сендер."""
        leftover = list(rows)
        client = create_client(sender_id)
        try:
            await emit_safe(phase="connect", current=sender_id)
            await asyncio.wait_for(client.connect(), timeout=25)
            if not await client.is_user_authorized():
                raise RuntimeError(f"Сессия не авторизована: {sender_id}")
            try:
                from_peer = await asyncio.wait_for(
                    _ensure_sender_in_relay(client, str(chat_id), invite_link),
                    timeout=40,
                )
            except asyncio.TimeoutError as exc:
                raise TimeoutError("Чат шаблонів не відкрився за 40 с") from exc
        except MailingStopped:
            if client.is_connected():
                await client.disconnect()
            raise
        except Exception as exc:
            async with progress_lock:
                account_errors.append({"username": sender_id, "error": f"Не підключився: {exc}"[:220]})
                await emit(accountErrors=list(account_errors))
            if client.is_connected():
                await client.disconnect()
            return leftover

        async with progress_lock:
            if sender_id not in joined:
                joined.append(sender_id)
            await emit(senders=list(joined), phase="send", current=sender_id)

        sent_in_burst = 0
        try:
            while leftover:
                await _wait(0, cancel_event)
                row = leftover[0]
                store_name = _store_name(row)
                label = f"{sender_id} → {_target_label(row)}"
                try:
                    entity = await _resolve_target(client, row)
                except FloodWaitError as wait_exc:
                    pause = min(int(getattr(wait_exc, "seconds", 0) or 0) + 1, 900)
                    await emit_safe(phase="wait", current=label)
                    await _wait(pause, cancel_event)
                    try:
                        entity = await _resolve_target(client, row)
                    except Exception as exc:
                        leftover.pop(0)
                        await fail_row(store_name, str(exc))
                        continue
                except Exception as exc:
                    leftover.pop(0)
                    await fail_row(store_name, str(exc))
                    continue

                lang_map = await asyncio.to_thread(
                    languages_for_entities,
                    [entity],
                    default=default_language,
                )
                lang = lang_map.get(int(getattr(entity, "id", 0) or 0), default_language)
                if lang not in ("pl", "ru"):
                    lang = default_language if default_language in ("pl", "ru") else "ru"
                msg_id = int(relay.get(lang) or relay.get("ru") or 0)
                leftover.pop(0)
                if not msg_id:
                    await fail_row(store_name, "Нет шаблона для языка")
                    continue

                delivered = False
                await emit_safe(phase="send", current=label)
                try:
                    for _attempt in range(2):
                        try:
                            await asyncio.wait_for(
                                client.forward_messages(entity, msg_id, from_peer),
                                timeout=40,
                            )
                            delivered = True
                            break
                        except FloodWaitError as wait_exc:
                            pause = min(int(getattr(wait_exc, "seconds", 0) or 0) + 1, 900)
                            await emit_safe(phase="wait", current=label)
                            await _wait(pause, cancel_event)
                except UserIsBlockedError:
                    await fail_row(store_name, "Пользователь заблокировал")
                except Exception as exc:
                    lower = str(exc).lower()
                    if "can't forward" in lower or "protected chat" in lower:
                        await fail_row(store_name, "Нет доступа к чату шаблонов")
                    else:
                        await fail_row(store_name, str(exc))

                if delivered:
                    async with progress_lock:
                        sent.append(store_name)
                        sent_in_burst += 1
                        await emit(sent=list(sent), failed=list(failed), pending=_pending())

                if not leftover:
                    break
                if delivered and sent_in_burst >= burst_size:
                    sent_in_burst = 0
                    gap = random.randint(180, 300)
                elif delivered:
                    gap = random.randint(20, 45)
                else:
                    gap = random.randint(8, 15)
                next_at = (datetime.now(timezone.utc) + timedelta(seconds=gap)).isoformat()
                await emit_safe(phase="wait", waitUntil=next_at, current=sender_id)
                await _wait(gap, cancel_event)
            return []
        except MailingStopped:
            raise
        except Exception as exc:
            async with progress_lock:
                account_errors.append({"username": sender_id, "error": f"Зупинився: {exc}"[:220]})
                await emit(accountErrors=list(account_errors))
            return leftover
        finally:
            if client.is_connected():
                await client.disconnect()

    def _split(rows: list[dict], owners: list[str]) -> dict[str, list[dict]]:
        buckets = {sid: [] for sid in owners}
        for index, row in enumerate(rows):
            buckets[owners[index % len(owners)]].append(row)
        return buckets

    async def _wave(owners: list[str], rows: list[dict]) -> list:
        buckets = _split(rows, owners)

        async def guarded(sender_id: str) -> list[dict]:
            chunk = buckets[sender_id]
            if not chunk:
                return []
            async with sem:
                async with sender_lock(sender_id):
                    return await deliver_rows(sender_id, chunk)

        return await asyncio.gather(
            *[guarded(sid) for sid in owners],
            return_exceptions=True,
        )

    id_values = [
        str(row.get("value") or "")
        for row in targets
        if row.get("kind") == "id"
    ]
    if id_values:
        known_names = await asyncio.to_thread(usernames_by_telegram_ids, id_values)
        for row in targets:
            if row.get("kind") != "id":
                continue
            username = known_names.get(str(row.get("value") or "").strip())
            if username:
                row["kind"] = "username"
                row["value"] = username

    await emit(phase="connect", senders=list(ordered_senders), current=None)
    wave = await _wave(ordered_senders, list(targets))
    unsent: list[dict] = []
    live: list[str] = []
    for sender_id, result in zip(ordered_senders, wave):
        if isinstance(result, MailingStopped):
            raise result
        if isinstance(result, Exception):
            await fail_row(sender_id, str(result))
            continue
        if result:
            unsent.extend(result)
        else:
            live.append(sender_id)

    if unsent and live:
        wave2 = await _wave(live, unsent)
        unsent = []
        for sender_id, result in zip(live, wave2):
            if isinstance(result, MailingStopped):
                raise result
            if isinstance(result, Exception):
                await fail_row(sender_id, str(result))
                continue
            if result:
                unsent.extend(result)
    for row in unsent:
        await fail_row(_store_name(row), "Жоден акаунт не зміг доставити")

    await emit(
        phase="done",
        pending=0,
        waitUntil=None,
        current=None,
        senders=list(joined),
    )
    return {
        "sent": sent,
        "failed": failed,
        "relay": relay,
        "relayChatId": str(chat_id),
        "botUsername": bot_username,
        "senders": list(joined),
    }