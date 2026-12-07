"""单进程登录限流，限制认证校验的并发与频率。"""

from math import ceil
from threading import Lock
from time import monotonic


class LoginLimiter:
    def __init__(
        self, *, attempts: int = 10, window_seconds: int = 60, max_sources: int = 4096
    ) -> None:
        self.attempts = attempts
        self.window_seconds = window_seconds
        self.max_sources = max_sources
        self._windows: dict[str, tuple[float, int]] = {}
        self._lock = Lock()

    def reserve(self, source: str) -> int | None:
        now = monotonic()
        with self._lock:
            self._windows = {
                key: window for key, window in self._windows.items() if window[0] > now
            }
            if source not in self._windows:
                if len(self._windows) >= self.max_sources:
                    return self.window_seconds
                self._windows[source] = (now + self.window_seconds, 0)
            expires, count = self._windows[source]
            if count >= self.attempts:
                return max(1, ceil(expires - now))
            self._windows[source] = (expires, count + 1)
            return None

    def clear(self, source: str) -> None:
        with self._lock:
            self._windows.pop(source, None)


login_limiter = LoginLimiter()
