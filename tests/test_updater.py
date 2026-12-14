import time
import unittest
from unittest.mock import patch

from server import updater


def release(tag, assets=("TradeDeskAI-Setup.exe",)):
    return {"tag_name": tag, "body": "- Tính năng mới", "html_url": "https://github.com/x/releases/tag/" + tag,
            "assets": [{"name": n, "browser_download_url": "https://example/" + n} for n in assets]}


class UpdaterTest(unittest.TestCase):
    def use(self, rel):
        updater._cache.update(at=time.time(), release=rel)

    def tearDown(self):
        updater._cache.update(at=0.0, release=None)

    def test_parse(self):
        self.assertGreater(updater.parse("v1.10.0"), updater.parse("1.9.3"))
        self.assertEqual(updater.parse("v1.2.0"), (1, 2, 0))

    def test_newer_release_is_available(self):
        self.use(release("v99.0.0"))
        s = updater.status()
        self.assertTrue(s["available"])
        self.assertEqual((s["latest"], s["notes"]), ("99.0.0", "- Tính năng mới"))

    def test_same_or_older_release_is_not_available(self):
        self.use(release("v" + updater.VERSION))
        self.assertFalse(updater.status()["available"])
        self.use(release("v0.1.0"))
        self.assertFalse(updater.status()["available"])

    def test_no_release_or_offline(self):
        self.use(None)
        s = updater.status()
        self.assertFalse(s["available"])
        self.assertIsNone(s["latest"])

    def test_install_needs_packaged_app_and_asset(self):
        self.use(release("v99.0.0"))
        with patch.object(updater.config, "FROZEN", False):
            self.assertFalse(updater.status()["can_install"])
            self.assertRaises(ValueError, updater.install, lambda: None)
        self.use(release("v99.0.0", assets=()))
        with patch.object(updater.config, "FROZEN", True):
            self.assertFalse(updater.status()["can_install"])
        self.use(release("v99.0.0"))
        with patch.object(updater.config, "FROZEN", True):
            self.assertTrue(updater.status()["can_install"])


if __name__ == "__main__":
    unittest.main()
