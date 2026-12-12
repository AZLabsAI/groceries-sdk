from __future__ import annotations

from typing import TYPE_CHECKING, Any
from .models import GroceryRecovery

if TYPE_CHECKING:
    from .models import RateLimitInfo


class AzLabsError(Exception):
    """Base exception raised for AZ Labs Grocery Data API errors."""

    def __init__(
        self,
        message: str,
        *,
        status: int = 0,
        code: str = "azlabs_error",
        rate_limit: RateLimitInfo | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code
        self.rate_limit = rate_limit
        self.details = details or {}
        self.recovery = GroceryRecovery.from_dict(self.details.get("recovery"))


class AzLabsAuthError(AzLabsError):
    """Raised on HTTP 401 (invalid/missing key) or HTTP 403 (plan/tier restriction)."""

    def __init__(
        self,
        message: str,
        *,
        status: int = 401,
        code: str = "auth_error",
        rate_limit: RateLimitInfo | None = None,
        details: dict[str, Any] | None = None,
        required_plan: str | None = None,
    ) -> None:
        super().__init__(
            message,
            status=status,
            code=code,
            rate_limit=rate_limit,
            details=details,
        )
        self.required_plan = required_plan


class AzLabsRateLimitError(AzLabsError):
    """Raised on HTTP 429, including the independent short-term attempt limit."""

    def __init__(
        self,
        message: str,
        *,
        status: int = 429,
        code: str = "rate_limit_exceeded",
        rate_limit: RateLimitInfo | None = None,
        details: dict[str, Any] | None = None,
        retry_after_seconds: int | None = None,
        resets_at: str | None = None,
        upgrade_url: str | None = None,
        plan_url: str | None = None,
    ) -> None:
        super().__init__(
            message,
            status=status,
            code=code,
            rate_limit=rate_limit,
            details=details,
        )
        self.retry_after_seconds = retry_after_seconds
        self.resets_at = resets_at
        self.upgrade_url = upgrade_url
        self.plan_url = plan_url


class AzLabsValidationError(AzLabsError):
    """Raised on HTTP 400 or invalid client-side parameters."""

    def __init__(
        self,
        message: str,
        *,
        status: int = 400,
        code: str = "validation_error",
        rate_limit: RateLimitInfo | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            message,
            status=status,
            code=code,
            rate_limit=rate_limit,
            details=details,
        )


class AzLabsNotFoundError(AzLabsError):
    """Raised on HTTP 404 when a requested retailer product is not found."""

    def __init__(
        self,
        message: str,
        *,
        status: int = 404,
        code: str = "not_found",
        rate_limit: RateLimitInfo | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            message,
            status=status,
            code=code,
            rate_limit=rate_limit,
            details=details,
        )
