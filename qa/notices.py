"""Compare the notices inventory with every npm lock entry, without installing."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--write', action='store_true', help='refresh the inventory table')
args = parser.parse_args()
notices = root / 'THIRD-PARTY-NOTICES.md'
current = notices.read_text(encoding='utf-8')
marker = '<!-- inventory -->\n'
intro, sep, _ = current.partition(marker)
if not sep:
    raise SystemExit('Missing inventory marker')

rows = defaultdict(list)
count = 0
for part in ('gateway', 'ledger', 'qa', 'web'):
    folder = root / part
    manifest = json.loads((folder / 'package.json').read_text())
    lock = json.loads((folder / 'package-lock.json').read_text())
    packages = lock['packages']
    if not (manifest['version'] == lock['version'] == packages['']['version']):
        raise SystemExit(f'{part}: inconsistent version')
    for path, package in packages.items():
        if not path:
            continue
        name = package.get('name', path.split('node_modules/')[-1])
        key = name, package['version'], package.get('license') or 'Missing'
        scope = part + (' (dev)' if package.get('dev') else '')
        rows[key].append(scope)
        count += 1

expected = intro + marker + '\n| Package | Version | Licence | Scope |\n| --- | --- | --- | --- |\n'
for (name, version, licence), scopes in sorted(rows.items()):
    expected += f'| `{name}` | {version} | {licence} | {", ".join(scopes)} |\n'
if args.write:
    notices.write_text(expected, encoding='utf-8')
elif current != expected:
    raise SystemExit('Lockfiles changed. Run python3 qa/notices.py --write and review the terms.')
print(f'{count} lock entries, {len(rows)} package/version/licence combinations.')
