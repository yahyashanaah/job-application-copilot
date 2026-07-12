from __future__ import annotations

import os
from dataclasses import dataclass

from fastapi import Header, HTTPException
import jwt
from jwt import InvalidTokenError, PyJWKClient

from backend.job_copilot.config import load_env_files


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: str
    email: str | None = None
    access_token: str = ""


def current_user(authorization: str | None = Header(default=None)) -> AuthenticatedUser:
    load_env_files()
    supabase_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    jwks_url = os.environ.get("SUPABASE_JWKS_URL", "").strip()
    jwt_secret = os.environ.get("SUPABASE_JWT_SECRET", "").strip()
    require_auth = os.environ.get("JOB_COPILOT_REQUIRE_AUTH", "false").lower() in {"1", "true", "yes"}

    if not jwks_url and supabase_url:
        jwks_url = f"{supabase_url}/auth/v1/.well-known/jwks.json"

    if not authorization and not require_auth:
        return AuthenticatedUser(user_id="local-dev-user")

    if not jwks_url and not jwt_secret:
        raise HTTPException(status_code=500, detail="Supabase JWT verification is not configured.")

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token.")

    token = authorization.split(" ", 1)[1].strip()
    claims = _verify_supabase_jwt(token, jwks_url=jwks_url, jwt_secret=jwt_secret, issuer=supabase_url)
    user_id = str(claims.get("sub") or "")
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid token: missing subject.")

    email = claims.get("email")
    return AuthenticatedUser(user_id=user_id, email=str(email) if email else None, access_token=token)


def _verify_supabase_jwt(
    token: str,
    *,
    jwks_url: str,
    jwt_secret: str = "",
    issuer: str = "",
) -> dict[str, object]:
    try:
        header = jwt.get_unverified_header(token)
        algorithm = str(header.get("alg") or "")
        options = {"require": ["exp", "sub"]}
        decode_kwargs: dict[str, object] = {
            "algorithms": [algorithm],
            "audience": "authenticated",
            "options": options,
        }
        if issuer:
            decode_kwargs["issuer"] = f"{issuer}/auth/v1"

        if algorithm in {"ES256", "RS256"} and jwks_url:
            signing_key = PyJWKClient(jwks_url, cache_jwk_set=True, lifespan=600).get_signing_key_from_jwt(token)
            return jwt.decode(token, signing_key.key, **decode_kwargs)

        if algorithm == "HS256" and jwt_secret:
            return jwt.decode(token, jwt_secret, **decode_kwargs)

        raise HTTPException(status_code=401, detail="Unsupported token algorithm or missing verification key.")
    except HTTPException:
        raise
    except (InvalidTokenError, ValueError) as error:
        raise HTTPException(status_code=401, detail="Invalid or expired bearer token.") from error
