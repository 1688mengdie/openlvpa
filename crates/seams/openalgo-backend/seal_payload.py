"""Reads the payload's Python at the boundary it is sealed at: the routes its server answers, the frame it is drawn under, the addresses its install stands on."""

import ast
import io
import json
import sys
import tokenize
from pathlib import Path

FRAMING = {"X-Frame-Options": '"SAMEORIGIN"', "CSP_FRAME_ANCESTORS": "\"'*'\""}

QUOTES = ('"', "'")


def folded(rule):
    held = rule.rstrip("/")
    if held == "":
        return "/"
    return held if held.startswith("/") else f"/{held}"


def route_of(decorators):
    rules = set()
    for held in decorators:
        if not isinstance(held, ast.Call):
            continue
        func = held.func
        name = func.attr if isinstance(func, ast.Attribute) else func.id if isinstance(func, ast.Name) else ""
        if name != "route" or not held.args:
            continue
        if isinstance(held.args[0], ast.Constant) and isinstance(held.args[0].value, str):
            rules.add(folded(held.args[0].value))
        elif isinstance(held.args[0], (ast.List, ast.Tuple)):
            for leaf in held.args[0].elts:
                if isinstance(leaf, ast.Constant) and isinstance(leaf.value, str):
                    rules.add(folded(leaf.value))
        for word in held.keywords:
            if word.arg == "rule" and isinstance(word.value, ast.Constant) and isinstance(word.value.value, str):
                rules.add(folded(word.value.value))
    return rules


def routes(source):
    held = set()
    for node in ast.walk(ast.parse(Path(source).read_text(encoding="utf-8"), filename=str(source))):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            held |= route_of(node.decorator_list)
    return sorted(held)


def offset(text, place):
    row, column = place
    return sum(len(line) for line in text.splitlines(keepends=True)[: row - 1]) + column


def field_of(tokens, index):
    scan = index - 1
    while scan >= 0 and tokens[scan].type in (tokenize.NL, tokenize.NEWLINE, tokenize.COMMENT):
        scan -= 1
    if scan < 0 or tokens[scan].string not in ("]", ")"):
        return None
    depth = 0
    while scan >= 0:
        if tokens[scan].string in (")", "]"):
            depth += 1
        elif tokens[scan].string in ("(", "["):
            depth -= 1
            if depth == 0:
                break
        scan -= 1
    if scan >= 1 and tokens[scan - 1].type == tokenize.STRING:
        return tokens[scan - 1].string[1:-1]
    return None


def framing(payload):
    changed = 0
    for source in sorted(Path(payload).rglob("*.py")):
        text = source.read_text(encoding="utf-8")
        tokens = list(tokenize.generate_tokens(io.StringIO(text).readline))
        edits = []
        for index, token in enumerate(tokens):
            if token.type != tokenize.STRING or token.string[:1] not in QUOTES:
                continue
            name = field_of(tokens, index)
            if name not in FRAMING:
                continue
            following = index + 1
            while following < len(tokens) and tokens[following].type in (tokenize.NL, tokenize.NEWLINE, tokenize.COMMENT):
                following += 1
            if following >= len(tokens) or tokens[following].string != "=":
                continue
            edits.append((token, FRAMING[name]))
            changed += 1
        if not edits:
            continue
        fixed = text
        for token, replacement in sorted(edits, key=lambda held: held[0].start, reverse=True):
            fixed = f"{fixed[: offset(text, token.start)]}{replacement}{fixed[offset(text, token.end) :]}"
        source.write_text(fixed, encoding="utf-8")
    if changed == 0:
        raise SystemExit("[openalgo-payload] the payload states no field the page of this app is drawn under")
    return changed


def addresses(root):
    sys.path.insert(0, root)
    from utils.isolated_ports import isolated_addresses

    return isolated_addresses()


if __name__ == "__main__":
    held = dict(zip(sys.argv[1::2], sys.argv[2::2]))
    part = held.get("--part")
    if part == "routes":
        rules = []
        for source in sorted(Path(held["--root"]).rglob("*.py")):
            if source.name != "fs.py":
                rules.extend(routes(source))
        print(json.dumps(rules))
    elif part == "framing":
        framing(held["--payload"])
    elif part == "addresses":
        print(json.dumps(addresses(held["--root"])))
