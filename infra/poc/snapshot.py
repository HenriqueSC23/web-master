#!/usr/bin/env python3
"""Private SQL+files snapshot of the WebMaster lab before mutation tests.
Default is a read-only inventory. Capture briefly stops only this project's web
services and restarts them in finally. No restore has been certified by this tool.
Run from the checkout that owns infra/poc/.local/secrets (currently c03b).
"""
import argparse, datetime, hashlib, json, pathlib, subprocess, sys, time

ARGS = argparse.ArgumentParser(description=__doc__)
ARGS.add_argument('mode', nargs='?', default='plan', choices=['plan', 'capture'])
ARGS.add_argument('--lab-dir', type=pathlib.Path, help='Operational infra/poc directory owning local secrets')
OPTIONS = ARGS.parse_args()
HERE = (OPTIONS.lab_dir or pathlib.Path(__file__).resolve().parent).resolve()
DOCKER = r'C:\Program Files\Docker\Docker\resources\bin\docker.exe'
PROJECT = 'webmaster-poc'
EXPECTED = {f'{PROJECT}-{s}-1': s for s in ['wp-a', 'wp-b', 'db-a', 'db-b']}
COMPOSE = [DOCKER, 'compose', '-p', PROJECT, '-f', str(HERE / 'compose.yaml')]

def call(args, **kwargs):
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       timeout=180, **kwargs)
    if p.returncode:
        raise RuntimeError('Lab command failed; raw output withheld')
    return p.stdout

def inventory():
    names = call([DOCKER, 'ps', '-a', '--filter', f'label=com.docker.compose.project={PROJECT}',
                  '--format', '{{.Names}}']).decode().splitlines()
    if set(names) != set(EXPECTED):
        raise RuntimeError('Unexpected lab container inventory')
    records = json.loads(call([DOCKER, 'inspect', *names]))
    result = {}
    for c in records:
        name = c['Name'].lstrip('/')
        labels = c['Config'].get('Labels', {})
        if (labels.get('com.docker.compose.project') != PROJECT or
                labels.get('org.webmaster.poc') != 'lab' or
                labels.get('com.docker.compose.service') != EXPECTED[name]):
            raise RuntimeError('Lab ownership label mismatch')
        if not c['State']['Running'] or c['State'].get('Health', {}).get('Status') != 'healthy':
            raise RuntimeError('Lab must be running and healthy')
        service = EXPECTED[name]
        target = '/var/www/html' if service.startswith('wp-') else '/var/lib/mysql'
        mounts = [m for m in c['Mounts'] if m['Destination'] == target and m['Type'] == 'volume']
        expected_volume = f'{PROJECT}_{service}-' + ('html' if service.startswith('wp-') else 'data')
        if len(mounts) != 1 or mounts[0]['Name'] != expected_volume:
            raise RuntimeError('Unexpected lab volume')
        result[service] = {'name': name, 'volume': expected_volume, 'image': c['Config']['Image']}
    volumes = json.loads(call([DOCKER, 'volume', 'inspect', *[v['volume'] for v in result.values()]]))
    for v in volumes:
        if v.get('Labels', {}).get('com.docker.compose.project') != PROJECT or v.get('Labels', {}).get('org.webmaster.poc') != 'lab':
            raise RuntimeError('Lab volume label mismatch')
    return result

def stream_file(args, destination):
    with destination.open('xb') as out:
        p = subprocess.run(args, stdout=out, stderr=subprocess.PIPE, timeout=180)
    if p.returncode or destination.stat().st_size == 0:
        raise RuntimeError('Snapshot stream failed; partial output preserved privately')
    with destination.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    return {'file': destination.name, 'bytes': destination.stat().st_size, 'sha256': digest}

def cleanup_helper(name, stamp):
    # Only this invocation's uniquely named, read-only helper may be removed.
    found = call([DOCKER, 'ps', '-aq', '--filter', f'name=^/{name}$',
                  '--filter', 'label=org.webmaster.poc=snapshot',
                  '--filter', f'label=org.webmaster.snapshot={stamp}']).decode().splitlines()
    if not found:
        return
    if len(found) != 1:
        raise RuntimeError('Unexpected snapshot helper inventory')
    info = json.loads(call([DOCKER, 'inspect', found[0]]))[0]
    labels = info['Config'].get('Labels', {})
    if info['Name'] != '/' + name or labels.get('org.webmaster.poc') != 'snapshot' or labels.get('org.webmaster.snapshot') != stamp:
        raise RuntimeError('Snapshot helper ownership mismatch')
    call([DOCKER, 'rm', '-f', found[0]])


def recover_web(report):
    # A transient start failure must not skip recovery or the health check.
    for attempt in range(1, 4):
        report['restartAttempts'] = attempt
        try:
            call(COMPOSE + ['start', 'wp-a', 'wp-b'])
        except (RuntimeError, OSError, subprocess.TimeoutExpired):
            pass
        for tick in range(30):
            try:
                inventory()
                report['servicesHealthyAfterCapture'] = True
                return
            except (RuntimeError, OSError, subprocess.TimeoutExpired):
                time.sleep(1)
    report['servicesHealthyAfterCapture'] = False
    raise RuntimeError('Lab web services did not recover; explicit local recovery required')


def main():
    mode = OPTIONS.mode
    if not (HERE / 'compose.yaml').is_file() or not (HERE / 'lab.lock.json').is_file():
        raise RuntimeError('Expected operational infra/poc configuration')
    resources = inventory()
    if mode == 'plan':
        print(json.dumps({'mode': mode, 'project': PROJECT, 'services': sorted(resources),
                          'effect': 'capture stops only wp-a/wp-b and restarts them'}))
        return
    if not (HERE / '.local' / 'secrets' / 'wp-a-admin-password').is_file():
        raise RuntimeError('Run capture in the operational checkout; do not create new secrets')
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    folder = HERE / '.local' / 'snapshots' / stamp
    folder.mkdir(parents=True, exist_ok=False)
    lock = json.loads((HERE / 'lab.lock.json').read_text(encoding='utf-8'))
    helper = lock['images']['wpcli']['ref']
    if '@sha256:' not in helper:
        raise RuntimeError('Snapshot helper must be pinned by digest')
    report = {'project': PROJECT, 'capturedAt': stamp, 'restoreTested': False,
              'consistency': 'web writers stopped; SQL transaction then read-only files per site', 'artifacts': []}
    try:
        call(COMPOSE + ['stop', '-t', '20', 'wp-a', 'wp-b'])
        for site in ['a', 'b']:
            shell = 'export MYSQL_PWD="$(cat /run/secrets/db-' + site + '-password)"; exec mariadb-dump --user=wordpress --single-transaction --quick --skip-lock-tables wordpress'
            report['artifacts'].append(stream_file([DOCKER, 'exec', resources[f'db-{site}']['name'], 'sh', '-c', shell], folder / f'{site}-wordpress.sql'))
            helper_name = f'webmaster-snapshot-{stamp.lower()}-{site}'
            try:
                report['artifacts'].append(stream_file([DOCKER, 'run', '--rm', '--name', helper_name, '--network', 'none', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--label', 'org.webmaster.poc=snapshot', '--label', f'org.webmaster.snapshot={stamp}', '--user', '0:0', '--mount', f'type=volume,src={resources[f"wp-{site}"]["volume"]},dst=/snapshot,readonly', '--entrypoint', 'tar', helper, '-czf', '-', '-C', '/snapshot', '.'], folder / f'{site}-wordpress.tar.gz'))
            finally:
                cleanup_helper(helper_name, stamp)
        report['complete'] = True
    finally:
        try:
            recover_web(report)
        finally:
            (folder / 'snapshot.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps({'project': PROJECT, 'complete': report.get('complete', False),
                      'privateSnapshot': str(folder), 'artifacts': len(report['artifacts']), 'restoreTested': False}))

if __name__ == '__main__':
    try: main()
    except (RuntimeError, OSError, subprocess.TimeoutExpired):
        print('Snapshot refused or failed; inspect private files locally, no raw data was logged.', file=sys.stderr)
        sys.exit(1)
