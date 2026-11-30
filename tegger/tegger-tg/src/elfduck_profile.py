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
from telethon.tl.types import InputPhoto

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
    "elfduck_team",
    "elfduck_help",
    "elfduck_order",
    "elfduck_sales",
    "elfduck_club",
    "elfduck_world",
    "elfduck_plus",
    "elfduck_pro",
    "elfduck_one",
    "elfduck_two",
    "elfduck_three",
    "elfduck_four",
    "elfduck_five",
    "elfduck_six",
    "elfduck_seven",
    "elfduck_eight",
    "elfduck_nine",
    "elfduck_ten",
)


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

    if current.lower().startswith("elfduck") or current.lower().startswith("elf_duck"):
        add(current)
    for name in _USERNAME_BASES:
        add(name)
    tail = str(telegram_id or "")[-6:]
    if tail:
        add(f"elfduck_{tail}")
    return ordered


async def _claim_username(client, current: str, telegram_id: int) -> str:
    last_error: BaseException | None = None
    for name in _username_candidates(current, telegram_id):
        if name.lower() == current.lower() and current:
            return current
        try:
            await client(functions.account.UpdateUsernameRequest(username=name))
            return name
        except UsernameNotModifiedError:
            return name
        except (UsernameOccupiedError, UsernameInvalidError) as exc:
            last_error = exc
        except FloodWaitError as exc:
            await asyncio.sleep(min(int(getattr(exc, "seconds", 0) or 1), 40))
            try:
                await client(functions.account.UpdateUsernameRequest(username=name))
                return name
            except (UsernameOccupiedError, UsernameInvalidError) as retry_exc:
                last_error = retry_exc
    detail = str(last_error or "все варианты заняты")
    raise RuntimeError(f"Не вдалося зайняти username: {detail[:120]}")


async def _set_avatar(client) -> None:
    if not AVATAR_ASSET.is_file():
        raise FileNotFoundError(f"Немає аватара ELF DUCK: {AVATAR_ASSET}")
    photos = await client.get_profile_photos("me")
    usable = [photo for photo in photos if getattr(photo, "access_hash", None)]
    if usable:
        try:
            await client(
                functions.photos.DeletePhotosRequest(
                    id=[
                        InputPhoto(
                            id=photo.id,
                            access_hash=photo.access_hash,
                            file_reference=photo.file_reference,
                        )
                        for photo in usable
                    ]
                )
            )
        except Exception:
            pass
    uploaded = await client.upload_file(str(AVATAR_ASSET))
    await client(functions.photos.UploadProfilePhotoRequest(file=uploaded))


async def apply_elfduck_profile(client) -> dict:
    """Ставить російське ім'я, опис, вільний elfduck-username і аватар."""
    if not await client.is_user_authorized():
        raise RuntimeError("Сессия не авторизована")
    me = await client.get_me()
    await client(
        functions.account.UpdateProfileRequest(
            first_name=FIRST_NAME,
            last_name=LAST_NAME,
            about=BIO,
        )
    )
    current = str(me.username or "")
    username_error = ""
    try:
        username = await _claim_username(client, current, int(getattr(me, "id", 0) or 0))
    except Exception as exc:
        username = current
        username_error = str(exc)[:180]
    await _set_avatar(client)
    verified = await client.get_me()
    return {
        "username": str(verified.username or username or ""),
        "firstName": FIRST_NAME,
        "bio": BIO,
        "telegramId": int(getattr(verified, "id", 0) or 0),
        "avatar": True,
        "usernameError": username_error,
    }
