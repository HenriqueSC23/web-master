import importlib.util
import json
import pathlib
import subprocess
import sys
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('snapshot', pathlib.Path(__file__).with_name('snapshot.py'))
snapshot = importlib.util.module_from_spec(spec)
with patch.object(sys, 'argv', ['snapshot.py', 'plan']):
    spec.loader.exec_module(snapshot)


class RecoveryTests(unittest.TestCase):
    def test_retries_start_after_timeout_and_waits_for_health(self):
        attempts = []
        def command(args):
            attempts.append(args)
            if len(attempts) == 1:
                raise subprocess.TimeoutExpired(args, 1)
            return b''
        checks = [RuntimeError('not healthy')] * 30 + [{}]
        report = {}
        with patch.object(snapshot, 'call', side_effect=command), patch.object(snapshot, 'inventory', side_effect=checks), patch.object(snapshot.time, 'sleep'):
            snapshot.recover_web(report)
        self.assertEqual(len(attempts), 2)
        self.assertTrue(all(args[-3:] == ['start', 'wp-a', 'wp-b'] for args in attempts))
        self.assertEqual(report, {'restartAttempts': 2, 'servicesHealthyAfterCapture': True})

    def test_recovery_is_bounded_and_reports_failure(self):
        report = {}
        with patch.object(snapshot, 'call', side_effect=RuntimeError('start failed')) as command, patch.object(snapshot, 'inventory', side_effect=RuntimeError('not healthy')) as check, patch.object(snapshot.time, 'sleep'):
            with self.assertRaisesRegex(RuntimeError, 'explicit local recovery'):
                snapshot.recover_web(report)
        self.assertEqual(command.call_count, 3)
        self.assertEqual(check.call_count, 90)
        self.assertFalse(report['servicesHealthyAfterCapture'])

    def test_cleanup_removes_only_matching_owned_helper(self):
        name = 'webmaster-snapshot-owned-a'
        stamp = 'owned'
        record = {'Name': '/' + name, 'Config': {'Labels': {'org.webmaster.poc': 'snapshot', 'org.webmaster.snapshot': stamp}}}
        with patch.object(snapshot, 'call', side_effect=[b'owned-id\n', json.dumps([record]).encode(), b'']) as command:
            snapshot.cleanup_helper(name, stamp)
        self.assertEqual(command.call_args.args[0], [snapshot.DOCKER, 'rm', '-f', 'owned-id'])

    def test_cleanup_refuses_wrong_owner_without_removal(self):
        record = {'Name': '/unrelated-helper', 'Config': {'Labels': {'org.webmaster.poc': 'other'}}}
        with patch.object(snapshot, 'call', side_effect=[b'other-id\n', json.dumps([record]).encode()]) as command:
            with self.assertRaisesRegex(RuntimeError, 'ownership mismatch'):
                snapshot.cleanup_helper('webmaster-snapshot-owned-a', 'owned')
        self.assertEqual(command.call_count, 2)


if __name__ == '__main__':
    unittest.main()
