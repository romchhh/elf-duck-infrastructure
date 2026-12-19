"""Профиль Telegram-аккаунта магазина: имя, описание, username и аватар ELF DUCK."""

from __future__ import annotations

import asyncio
from pathlib import Path

from telethon.errors import (
    FloodWaitError,
    UsernameInvalidError,
    UsernameNotModifiedError,
    UsernameOccupiedError,
)
from telethon.tl import functions

AVATAR_ASSET = Path(__file__).resolve().parents[1] / "assets" / "elfduck_avatar.jpg"
FIRST_NAME = "Эльф Дак"
LAST_NAME = ""
BIO = "Магазин ELF DUCK\nhttps://t.me/elfduck_store_bot?startapp"

_USERNAME_BASES = (
    "elfduck",
    "elf_duck",
    "elfduck_shop",
    "elfduck_store",
    "elfduck_pl",
    "elfduck_market",
    "elfduck_vape",
    "elfduck_official",
    "elfduck_info",
)

# Telegram username writes flood quickly. A short unique candidate first,
# then a few branded names, is enough. Occupied names are skipped via CheckUsername.
_MAX_USERNAME_ATTEMPTS = 4


def _is_elfduck_username(value: str) -> bool:
    name = str(value or "").strip().lstrip("@").lower()
    return name.startswith("elfduck") or name.startswith("elf_duck")


def _username_candidates(current: str, telegram_id: int) -> list[str]:
    ordered: list[str] = []
    seen: set[str] = set()

    def add(value: str) -> None:
        name = str(value or "").strip().lstrip("@")
        key = name.lower()
        if not name or key in seen:
            return
        seen.add(key)
        ordered.append(name)

    if _is_elfduck_username(current):
        add(current)
    tail = str(telegram_id or "")[-6:]
    if tail:
        add(f"elfduck_{tail}")
        add(f"elf_duck_{tail}")
    for name in _USERNAME_BASES:
        add(name)
    return ordered


async def _call(client, request, timeout: float):
    return await asyncio.wait_for(client(request), timeout=timeout)


async def _claim_username(client, current: str, telegram_id: int) -> str:
    if _is_elfduck_username(current):
        return current

    last_error: BaseException | None = None
    attempts = 0
    for name in _username_candidates(current, telegram_id):
        if name.lower() == current.lower() and current:
            return current
        if attempts >= _MAX_USERNAME_ATTEMPTS:
            break
        try:
            available = await _call(
                client,
                functions.account.CheckUsernameRequest(username=name),
                8,
            )
        except FloodWaitError as exc:
            last_error = exc
            break
        except (UsernameOccupiedError, UsernameInvalidError) as exc:
            last_error = exc
            continue
        if not available:
            last_error = RuntimeError(f"{name} занят")
            continue
        attempts += 1
        try:
            await _call(
                client,
                functions.account.UpdateUsernameRequest(username=name),
                8,
            )
            return name
        except UsernameNotModifiedError:
            return name
        except (UsernameOccupiedError, UsernameInvalidError) as exc:
            last_error = exc
        except FloodWaitError as exc:
            last_error = exc
            break
    if current:
        return current
    detail = str(last_error or "все варианты заняты")
    raise RuntimeError(f"Не вдалося зайняти username: {detail[:120]}")


async def _set_avatar(client) -> None:
    if not AVATAR_ASSET.is_file():
        raise FileNotFoundError(f"Немає аватара ELF DUCK: {AVATAR_ASSET}")
    uploaded = await asyncio.wait_for(client.upload_file(str(AVATAR_ASSET)), timeout=12)
    await _call(client, functions.photos.UploadProfilePhotoRequest(file=uploaded), 12)


async def apply_elfduck_profile(client) -> dict:
    """Ставить російське ім'я, опис, вільний elfduck-username і аватар."""
    client.flood_sleep_threshold = 0
    if not await asyncio.wait_for(client.is_user_authorized(), timeout=8):
        raise RuntimeError("Сессия не авторизована")
    me = await asyncio.wait_for(client.get_me(), timeout=8)
    await _call(
        client,
        functions.account.UpdateProfileRequest(
            first_name=FIRST_NAME,
            last_name=LAST_NAME,
            about=BIO,
        ),
        10,
    )
    current = str(me.username or "")
    username_error = ""
    try:
        username = await asyncio.wait_for(
            _claim_username(client, current, int(getattr(me, "id", 0) or 0)),
            timeout=16,
        )
    except Exception as exc:
        username = current
        username_error = str(exc)[:180]
    avatar_error = ""
    try:
        await asyncio.wait_for(_set_avatar(client), timeout=16)
    except Exception as exc:
        avatar_error = str(exc)[:180]
    verified = await asyncio.wait_for(client.get_me(), timeout=8)
    return {
        "username": str(verified.username or username or ""),
        "firstName": FIRST_NAME,
        "bio": BIO,
        "telegramId": int(getattr(verified, "id", 0) or 0),
        "avatar": not avatar_error,
        "usernameError": username_error or avatar_error,
    }
