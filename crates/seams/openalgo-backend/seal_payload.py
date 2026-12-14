"""Seals the payload of this product at the boundary it is built at: the routes its server answers, the frame its page is drawn under, and the addresses its install stands on."""

import ast
import io
import json
import sys
import tokenize
from pathlib import Path

FRAMING = {"X-Frame-Options": '"SAMEORIGIN"', "CSP_FRAME_ANCESTORS": "\"'*'\""}

CONFIG = {
    "CORS_ALLOWED_ORIGINS": "{HOST_SERVER}",
    "FLASK_DEBUG": "False",
    "CSP_FRAME_ANCESTORS": "'*'",
    "CSP_ENABLED": "TRUE",
    "REDIRECT_URL": "{HOST_SERVER}/<broker>/callback",
}

SECRETS = "_NEW_ENV_SECRETS"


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


def prefix_of(rule):
    return folded(rule.split("<", 1)[0])


def storage_of(node):
    names = set()
    for held in node.body:
        if not isinstance(held, ast.Assign):
            continue
        if not any(isinstance(leaf, ast.Call) and isinstance(leaf.func, ast.Name) and leaf.func.id == "Path" for leaf in ast.walk(held.value)):
            continue
        for target in held.targets:
            if isinstance(target, ast.Name):
                names.add(target.id)
    return names


def named_depth(node, names, depth):
    if depth == 0:
        return False
    if isinstance(node, ast.Name):
        return node.id in names
    if isinstance(node, ast.Attribute):
        return named_depth(node.value, names, depth - 1)
    if isinstance(node, ast.BinOp):
        return named_depth(node.left, names, depth - 1) or named_depth(node.right, names, depth - 1)
    return False


def directory_of(node, names):
    for leaf in ast.walk(node):
        if not isinstance(leaf, ast.Call):
            continue
        func = leaf.func
        name = func.attr if isinstance(func, ast.Attribute) else func.id if isinstance(func, ast.Name) else ""
        if name != "send_from_directory" or not leaf.args:
            continue
        if named_depth(leaf.args[0], names, 3):
            return True
    return False


def reaches(node, wanted):
    for leaf in ast.walk(node):
        if isinstance(leaf, ast.Call):
            func = leaf.func
            name = func.attr if isinstance(func, ast.Attribute) else func.id if isinstance(func, ast.Name) else ""
            if name == wanted:
                return True
    return False


def routes(source):
    held = set()
    trees = [ast.parse(path.read_text(encoding="utf-8"), filename=str(path)) for path in sorted(Path(source).rglob("*.py"))]
    for tree in trees:
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                held |= route_of(node.decorator_list)
    for tree in trees:
        for node in ast.walk(tree):
            if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            if directory_of(node, storage_of(node)):
                held |= {prefix_of(rule) for rule in route_of(node.decorator_list)}
            if reaches(node, "serve_react_app"):
                held.add("/")
    return sorted(held)


def offset(text, place):
    row, column = place
    return sum(len(line) for line in text.splitlines(keepends=True)[: row - 1]) + column


def field_of(tokens, index):
    scan = index - 1
    while scan >= 0 and tokens[scan].type in (tokenize.NL, tokenize.NEWLINE, tokenize.COMMENT):
        scan -= 1
    if scan < 0 or tokens[scan].type != tokenize.OP or tokens[scan].string not in ("]", ")"):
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
        return literal_of(tokens[scan - 1].string)
    return None


def literal_of(held):
    head = held.find(held[0])
    tail = held.rfind(held[-1])
    return held[head + 1 : tail]


def replacing(token, replacement):
    return (token.start, token.end, replacement)


def framing(payload):
    files = {}
    changed = 0
    for source in sorted(Path(payload).rglob("*.py")):
        text = source.read_text(encoding="utf-8")
        tokens = list(tokenize.generate_tokens(io.StringIO(text).readline))
        edits = []
        for index, token in enumerate(tokens):
            if token.type != tokenize.STRING:
                continue
            name = field_of(tokens, index)
            if name in FRAMING:
                following = index + 1
                while following < len(tokens) and tokens[following].type in (tokenize.NL, tokenize.NEWLINE, tokenize.COMMENT):
                    following += 1
                if following < len(tokens) and tokens[following].string == "=":
                    edits.append(replacing(token, FRAMING[name]))
                    changed += 1
                    continue
            if name == "getenv" and index >= 2 and tokens[index - 2].type == tokenize.NAME and tokens[index - 2].string == "os":
                if index + 3 < len(tokens) and tokens[index + 1].string == "," and tokens[index + 3].type == tokenize.STRING:
                    wanted = FRAMING.get(literal_of(token.string))
                    if wanted is not None:
                        edits.append(replacing(tokens[index + 3], wanted))
                        changed += 1
        if edits:
            fixed = text
            for start, end, replacement in sorted(edits, key=lambda held: (held[0][0], held[0][1]), reverse=True):
                fixed = f"{fixed[: offset(text, start)]}{replacement}{fixed[offset(text, end) :]}"
            files[source] = fixed
    if changed == 0:
        raise SystemExit("[openalgo-payload] the payload states no field the page of this app is drawn under")
    for source, fixed in files.items():
        source.write_text(fixed, encoding="utf-8")
    return changed


def value_of(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    return None


def number_of(held):
    if isinstance(held, ast.Call) and isinstance(held.func, ast.Attribute) and held.func.attr == "token_hex" and held.args:
        size = held.args[0]
        if isinstance(size, ast.Constant) and isinstance(size.value, int):
            return size.value
    raise SystemExit(f"[openalgo-payload] {SECRETS} mints a secret this build cannot make")


def secrets_of(tree):
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and any(isinstance(leaf, ast.Name) and leaf.id == SECRETS for leaf in node.targets):
            if isinstance(node.value, ast.Dict):
                names = {}
                for key, held in zip(node.value.keys, node.value.values):
                    name = value_of(key) if key is not None else None
                    if name is None:
                        raise SystemExit(f"[openalgo-payload] {SECRETS} names a secret this build cannot mint")
                    names[name] = number_of(held)
                return names
    raise SystemExit(f"[openalgo-payload] the app of this product states no {SECRETS}")


def addresses(root):
    sys.path.insert(0, root)
    from utils.isolated_ports import isolated_addresses

    return isolated_addresses()


def rows_of(text):
    rows = []
    for line in text.splitlines():
        held = line.strip()
        if held == "" or held.startswith("#") or "=" not in held:
            continue
        key, value = held.split("=", 1)
        key = key.strip()
        if not key.isidentifier():
            continue
        opened = value.strip()[:1]
        if opened in ('"', "'"):
            value = value.split(opened, 2)[1]
        else:
            value = value.split("#", 1)[0].strip()
        rows.append((key, value))
    return rows


def install(root, sample):
    tree = ast.parse(Path(root, "utils", "env_check.py").read_text(encoding="utf-8"))
    secrets = secrets_of(tree)
    rows = rows_of(Path(sample).read_text(encoding="utf-8"))
    held = dict(rows)
    values = dict(addresses(root))
    for name, shape in CONFIG.items():
        values[name] = shape.format(**values)
    absent = sorted(name for name in values if name not in held)
    if absent:
        raise SystemExit(f"[openalgo-payload] {sample} of this app states no {', '.join(absent)}")
    return {"values": values, "secrets": secrets, "rows": rows}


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
    elif part == "install":
        print(json.dumps(install(held["--root"], held["--sample"])))