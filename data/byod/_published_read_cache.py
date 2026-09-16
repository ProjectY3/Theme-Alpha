"""One store-owned validated proof; never used by management or external readers."""
from copy import deepcopy
from dataclasses import fields, is_dataclass
import sys
import threading


def _size(value, limit, seen=None):
    """Charge the complete retained object graph, stopping at the hard bound."""
    seen = set() if seen is None else seen
    if id(value) in seen:
        return 0
    seen.add(id(value))
    total = sys.getsizeof(value)
    # Exact built-ins cannot carry dataclass fields. Keep the original
    # isinstance container branches below for subclass accounting semantics.
    if type(value) in (str, bytes, int, float, bool, type(None)):
        return total
    if isinstance(value, dict):
        children = (item for pair in value.items() for item in pair)
    elif isinstance(value, (tuple, list)):
        children = iter(value)
    elif is_dataclass(value) and not isinstance(value, type):
        # Include dictionary keys/values and its allocation, not only fields.
        children = iter((vars(value),)) if hasattr(value, '__dict__') else (
            getattr(value, f.name) for f in fields(value))
    else:
        return limit + 1  # Unknown mutable types never become retained proofs.
    for child in children:
        if total > limit:
            break
        total += _size(child, limit - total, seen)
    return total


class ValidatedReadCache:
    # One entry, including its complete raw/config key and decoded object graph.
    MAX_BYTES = 64 * 1024 * 1024

    def __init__(self):
        self._entry = None
        self.byte_count = 0
        self._lock = threading.RLock()

    def clear(self):
        with self._lock:
            self._entry = None
            self.byte_count = 0

    def read(self, key, validate):
        with self._lock:
            if self._entry is not None and self._entry[0] == key:
                return deepcopy(self._entry[1])
            self.clear()
            result = validate()  # Exceptions cannot install a proof.
            entry = (key, result)
            size = _size(entry, self.MAX_BYTES)
            if size <= self.MAX_BYTES:
                retained = deepcopy(entry)
                size = _size(retained, self.MAX_BYTES)
                if size <= self.MAX_BYTES:
                    self._entry = retained
                    self.byte_count = size
            return result
