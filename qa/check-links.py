"""Check local Markdown destinations and GitHub-style heading fragments offline."""
import os
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
SKIP = {'.git', 'node_modules', 'dist', 'demo-dist', 'coverage', 'test-results', 'private'}
documents = {}
anchors = {}
errors = []


def markdown(path):
    fence = None
    for number, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        if fence:
            if re.fullmatch(r' {0,3}' + fence + fence[0] + r'*\s*', line):
                fence = None
        elif match := re.match(r' {0,3}(`{3,}|~{3,})', line):
            fence = match[1]
        else:
            yield number, re.sub(r'(`+)(.+?)\1', r'\2' if line.startswith('#') else '', line)


def headings(lines):
    used = set()
    previous = ''
    for _, line in lines:
        title = ''
        if match := re.match(r' {0,3}#{1,6}\s+(.+)', line):
            title = re.sub(r'\s+#+\s*$', '', match[1])
        elif re.fullmatch(r' {0,3}(?:=+|-+)\s*', line):
            title = previous
        previous = line
        if title:
            title = re.sub(r'!?\[([^]]*)\]\([^)]*\)|<[^>]+>', r'\1', title)
            base = re.sub(r'[^\w -]', '', title.strip().lower()).replace(' ', '-')
            slug = base
            i = 0
            while slug in used:
                i += 1
                slug = f'{base}-{i}'
            used.add(slug)
        used.update(re.findall(r'<(?:a|h[1-6])\s+(?:id|name)=["\']([^"\']+)', line))
    return used


for folder, dirs, files in os.walk(ROOT):
    dirs[:] = sorted(set(dirs) - SKIP)
    for name in files:
        path = Path(folder, name)
        if path.suffix.lower() in {'.md', '.markdown'}:
            documents[path] = list(markdown(path))
            anchors[path] = headings(documents[path])

# Inline links (including linked images), reference definitions and HTML links.
destination = re.compile(
    r'(?:\]\(\s*|^ {0,3}\[[^]]+\]:\s*)(?:<([^>]+)>|((?:[^\s()]|\([^()]*\))+))'
    r'|<(?:img|a)\b[^>]*?\b(?:src|href)=["\']([^"\']+)["\']', re.I)
count = 0
for source, lines in documents.items():
    labels = {m[1].casefold() for _, line in lines if (m := re.match(r' {0,3}\[([^]]+)\]:', line))}
    for number, line in lines:
        for ref in re.finditer(r'\[([^][\n]+)\]\[([^]\n]*)\]', line):
            label = ref[2] or ref[1]
            if label.casefold() not in labels:
                errors.append(f'{source.relative_to(ROOT)}:{number}: undefined reference {label}')
        for match in destination.finditer(line):
            raw = next(value for value in match.groups() if value)
            url = urlsplit(raw)
            if url.scheme or url.netloc:
                continue
            count += 1
            name = unquote(url.path)
            target = (source.parent / name).resolve() if name else source
            if name.startswith('/'):
                target = (ROOT / name.lstrip('/')).resolve()
            if not target.is_relative_to(ROOT) or not target.exists():
                reason = 'missing file or outside repository'
            elif url.fragment and target.suffix.lower() in {'.md', '.markdown'} and unquote(url.fragment) not in anchors.get(target, set()):
                reason = 'missing heading'
            else:
                continue
            errors.append(f'{source.relative_to(ROOT)}:{number}: {raw} ({reason})')

print(f'Checked {count} local destinations in {len(documents)} Markdown files.')
if errors:
    sys.exit('\n'.join(errors))
