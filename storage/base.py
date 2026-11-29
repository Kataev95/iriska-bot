"""Composition primitives without feature inheritance or implicit method discovery."""
from functools import wraps
from inspect import iscoroutinefunction


class Repository:
    """A domain's methods share the facade's connection, never a private DB."""

    def __init__(self, database):
        self.database = database

    def _require(self):
        return self.database._require()

    @property
    def _lock(self):
        return self.database._lock


def repository_method(repository, method):
    """Explicit compatibility alias; retain signature, docs and async semantics."""
    if iscoroutinefunction(method):
        @wraps(method)
        async def call(self, *args, **kwargs):
            return await getattr(getattr(self, repository), method.__name__)(*args, **kwargs)
    else:
        @wraps(method)
        def call(self, *args, **kwargs):
            return getattr(getattr(self, repository), method.__name__)(*args, **kwargs)
    return call
