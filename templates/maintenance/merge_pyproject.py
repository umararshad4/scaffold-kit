"""Merge additive recipe requirements into edited TOML, retaining user text and comments."""
import copy
import json
import re
import sys

try:
    import tomllib
except ImportError:
    sys.exit(78)


def requirement_name(value):
    match = re.match(r"\s*([\w.-]+)", value)
    if not match:
        raise ValueError(f"Unrecognized requirement: {value}")
    return re.sub(r"[-_.]+", "-", match[1]).lower()


def merge(old, local, new):
    before, edited, desired = map(tomllib.loads, (old, local, new))
    for table, key in [("project", "dependencies"), ("dependency-groups", "dev")]:
        previous = before.get(table, {}).get(key, [])
        requested = desired.get(table, {}).get(key, [])
        if previous == requested:
            continue
        if not all(item in requested for item in previous):
            raise ValueError(f"Removal or replacement in {table}.{key} requires manual review.")
        existing = edited.get(table, {}).get(key)
        if not isinstance(existing, list):
            raise ValueError(f"Missing dependency array {table}.{key}.")
        additions = []
        for item in requested:
            if item in previous:
                continue
            for value in existing:
                if isinstance(value, str) and value != item and requirement_name(value) == requirement_name(item):
                    raise ValueError(f"Conflicting requirement in {table}.{key}: {value}")
            if item not in existing:
                additions.append(item)
        if additions:
            expected = copy.deepcopy(edited)
            expected[table][key] = additions + existing
            # Try insertion only at a TOML array opening. Reparse and compare the entire
            # document to prove we changed precisely this table/key, even around strings or comments.
            for match in re.finditer(rf"(?m)^\s*(?:{key}|\"{key}\"|'{key}')\s*=\s*\[", local):
                at = match.end()
                delimiter = "\n    " if local[at:].lstrip(" \t").startswith(("\n", "\r")) else " "
                injected = "".join(delimiter + json.dumps(item) + "," for item in additions)
                candidate = local[:at] + injected + local[at:]
                try:
                    if tomllib.loads(candidate) != expected:
                        continue
                except tomllib.TOMLDecodeError:
                    continue
                local, edited = candidate, expected
                break
            else:
                raise ValueError(f"Cannot locate an editable {table}.{key} array.")
        before[table][key] = requested
    if before != desired:
        raise ValueError("Review additional pyproject.toml configuration changes manually.")
    return local


try:
    sys.stdout.write(merge(*json.load(sys.stdin)))
except (ValueError, KeyError, TypeError) as error:
    sys.exit(str(error))
