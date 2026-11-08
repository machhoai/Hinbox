import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts/g35'))
from app_paths import app_database


class AppPathTests(unittest.TestCase):
    def test_explicit_host_database_wins_over_logical_appdata_and_cwd(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            physical = root / 'resolved' / 'inbox.sqlite3'
            physical.parent.mkdir()
            physical.touch()
            result = app_database({'UNIFIEDINBOX_DATABASE': str(physical), 'UNIFIEDINBOX_APP_DATA': str(root / 'wrong')})
            self.assertEqual(result, physical.resolve())

    def test_never_creates_a_missing_database_or_accepts_relative_paths(self):
        for value in ['relative/inbox.sqlite3', str(Path(tempfile.gettempdir()) / 'missing-hinbox-directory' / 'inbox.sqlite3')]:
            with self.assertRaises((ValueError, FileNotFoundError)):
                app_database({'UNIFIEDINBOX_DATABASE': value})

    @unittest.skipUnless(sys.platform == 'win32', 'Windows verbatim path')
    def test_verbatim_host_path_is_usable_as_a_sqlite_uri(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'inbox.sqlite3'
            path.touch()
            result = app_database({'UNIFIEDINBOX_DATABASE': '\\\\?\\' + str(path)})
            self.assertFalse(result.as_uri().startswith('file://%3F'))
            self.assertEqual(result, path.resolve())
