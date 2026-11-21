"""Mailbox passwords, encrypted at rest.

The IMAP password has to be recoverable (the worker logs in with it every few
minutes), so it is encrypted, not hashed. The key is MAIL_SECRET_KEY when set,
otherwise derived from SECRET_KEY, which the API and the worker already share.
Rotating SECRET_KEY therefore means re-entering each mailbox password; the
console says so when decryption fails.
"""
from __future__ import annotations

import base64
import hashlib
import os

from cryptography.fernet import Fernet, InvalidToken


class PasswordUnreadable(Exception):
    """The stored password cannot be decrypted with the current key."""


def _fernet() -> Fernet:
    secret = os.getenv("MAIL_SECRET_KEY") or os.getenv("SECRET_KEY") or ""
    if not secret:
        if os.getenv("TESTING", "").lower() == "true":
            secret = "test-secret-key-not-for-production"
        else:
            raise RuntimeError("SECRET_KEY must be set to store mailbox passwords")
    digest = hashlib.sha256(("myzakat-mail-console:" + secret).encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_password(password: str) -> str:
    return _fernet().encrypt(password.encode("utf-8")).decode("ascii")


def decrypt_password(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError) as exc:
        raise PasswordUnreadable(
            "The saved password can no longer be read (the server key changed). "
            "Enter the mailbox password again."
        ) from exc
