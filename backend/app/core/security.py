"""Supabase access-token verification.

The project signs tokens with asymmetric keys (ES256), so tokens are verified
locally against the project's public JWKS - no JWT secret is needed and there is
no network call per request (keys are cached by PyJWKClient).
"""

from dataclasses import dataclass
from functools import lru_cache

import jwt

from app.core.config import get_settings
from app.core.exceptions import UnauthorizedError

ALLOWED_ALGORITHMS = ["ES256", "RS256"]


@dataclass(frozen=True)
class TokenClaims:
    user_id: str
    email: str | None
    role: str
    raw: dict


@lru_cache
def get_jwks_client() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(get_settings().supabase_jwks_url, cache_keys=True, lifespan=3600)


def _decode_jwt(token: str, key: object, issuer: str, *, leeway: int = 0) -> dict:
    return jwt.decode(
        token,
        key,  # type: ignore[arg-type]
        algorithms=ALLOWED_ALGORITHMS,
        audience="authenticated",
        issuer=issuer,
        leeway=leeway,
        options={"require": ["exp", "sub", "aud", "iss"]},
    )


def verify_access_token(token: str, jwks_client: jwt.PyJWKClient | None = None) -> TokenClaims:
    settings = get_settings()
    client = jwks_client or get_jwks_client()
    try:
        try:
            signing_key = client.get_signing_key_from_jwt(token)
        except jwt.PyJWKClientError:
            # Handle Supabase JWKS key rotation cleanly when no test fake is injected.
            if jwks_client is not None:
                raise
            get_jwks_client.cache_clear()
            client = get_jwks_client()
            signing_key = client.get_signing_key_from_jwt(token)

        try:
            claims = _decode_jwt(token, signing_key.key, settings.supabase_issuer, leeway=0)
        except jwt.ImmatureSignatureError:
            # Tolerate minor local-vs-Supabase clock drift (e.g. PC clock a few seconds behind).
            claims = _decode_jwt(token, signing_key.key, settings.supabase_issuer, leeway=60)
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Access token has expired") from exc
    except (jwt.PyJWTError, jwt.PyJWKClientError) as exc:
        raise UnauthorizedError("Invalid access token") from exc

    if claims.get("role") != "authenticated":
        raise UnauthorizedError("Invalid access token")

    return TokenClaims(
        user_id=claims["sub"],
        email=claims.get("email"),
        role=claims["role"],
        raw=claims,
    )
