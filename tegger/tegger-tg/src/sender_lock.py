"""Один Telegram-клієнт на акаунт. Інакше SQLite-сесія блокує розсилку назавжди."""

from __future__ import annotations

import asyncio

_LOCKS: dict[str, asyncio.Lock] = {}


def sender_lock(sender_id: str) -> asyncio.Lock:
    key = str(sender_id or "").strip() or "_"
    lock = _LOCKS.get(key)
    if lock is None:
        lock = asyncio.Lock()
        _LOCKS[key] = lock
    return lock
