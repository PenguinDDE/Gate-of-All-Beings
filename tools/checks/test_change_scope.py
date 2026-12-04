"""Focused tests for the path -> check-group selector used by CI."""
from pathlib import Path
import os
import shutil
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "tools" / "checks" / "change-scope.sh"
BASH = shutil.which("bash")

KEYS = {
    "full", "groups", "root_npm", "pnpm", "playwright", "pillow", "ffmpeg", "gallery_engine",
    "npm_modules", "build_modules", "build_homepage", "build_site", "portal", "shell_tests",
    "huiguan_register", "domain_scan", "module_lifecycle", "lifecycle_modules",
    "cards_navigation", "real_navigation", "verify", "regression_groups", "lab", "reason",
}


@unittest.skipUnless(BASH, "change-scope.sh needs bash")
class ChangeScopeTests(unittest.TestCase):
    def scope(self, *paths):
        env = {k: v for k, v in os.environ.items() if k not in ("BASE_SHA", "GITHUB_OUTPUT")}
        env["CHANGE_SCOPE_FILES"] = "\n".join(paths)
        completed = subprocess.run([BASH, str(SCRIPT)], cwd=ROOT, env=env,
                                   capture_output=True, text=True)
        self.assertEqual(completed.returncode, 0, completed.stderr)
        values = {}
        for line in completed.stdout.splitlines():
            key, separator, value = line.partition("=")
            if separator and key in KEYS:
                values[key] = value
        return values, completed.stdout

    def assert_groups(self, values, *expected):
        self.assertEqual(set(values["groups"].split()), set(expected))

    def test_markdown_only_keeps_the_light_path(self):
        values, output = self.scope("docs/development/CI_REGRESSION.md")
        self.assertEqual(values["full"], "false")
        self.assert_groups(values, "docs")
        self.assertEqual(values["regression_groups"], "")
        self.assertEqual(values["build_modules"], "")
        self.assertEqual(values["verify"], "")
        for flag in ("root_npm", "pnpm", "playwright", "pillow", "ffmpeg", "portal", "shell_tests", "lab"):
            self.assertEqual(values[flag], "false", flag)
        self.assertIn("selected groups: docs", output)

    def test_website_change_builds_only_the_homepage(self):
        values, _ = self.scope("apps/www/gallery/index.html")
        self.assert_groups(values, "www")
        self.assertEqual(values["full"], "false")
        self.assertEqual(values["gallery_engine"], "true")
        self.assertEqual(values["ffmpeg"], "true")
        self.assertEqual(values["build_homepage"], "true")
        self.assertEqual(values["build_modules"], "")
        self.assertEqual(values["root_npm"], "false")
        self.assertEqual(values["verify"], "homepage")
        self.assertEqual(values["domain_scan"], "true")
        self.assertEqual(values["regression_groups"], "tools,www")
        self.assertEqual(values["portal"], "false")

    def test_cards_change_builds_and_tests_only_cards(self):
        values, _ = self.scope("apps/cards/src/game.ts")
        self.assert_groups(values, "cards")
        self.assertEqual(values["full"], "false")
        self.assertEqual(values["root_npm"], "true")
        self.assertEqual(values["playwright"], "true")
        # The Cards/Slay navigation browser drives Cards, Slay and Management; Softie
        # is the anchor of the real mount harness. None of them runs its own tests.
        self.assertEqual(values["npm_modules"], "cards management softie")
        self.assertEqual(values["build_modules"], "cards slay management softie")
        self.assertEqual(values["lifecycle_modules"], "cards")
        self.assertEqual(values["module_lifecycle"], "true")
        self.assertEqual(values["cards_navigation"], "true")
        self.assertEqual(values["real_navigation"], "false")
        self.assertEqual(values["verify"], "modules")
        self.assertEqual(values["regression_groups"], "tools,cards")
        self.assertEqual(values["pillow"], "false")
        self.assertEqual(values["portal"], "false")

    def test_hall_change_installs_pillow_and_the_register_browser(self):
        values, _ = self.scope("apps/huiguan/server/app.py")
        self.assert_groups(values, "huiguan")
        self.assertEqual(values["pillow"], "true")
        self.assertEqual(values["huiguan_register"], "true")
        self.assertEqual(values["root_npm"], "true")
        self.assertEqual(values["build_modules"], "")
        self.assertEqual(values["build_homepage"], "false")
        self.assertEqual(values["regression_groups"], "tools,huiguan")

    def test_shared_package_selects_every_consumer(self):
        values, output = self.scope("packages/shared-ui/src/button.ts")
        self.assertEqual(values["full"], "true")
        self.assertEqual(values["groups"], "all")
        self.assertEqual(values["regression_groups"], "all")
        self.assertEqual(values["build_modules"], "all")
        self.assertEqual(values["verify"], "modules,homepage,site")
        for flag in ("root_npm", "pnpm", "playwright", "pillow", "ffmpeg", "portal", "lab"):
            self.assertEqual(values[flag], "true", flag)
        self.assertIn("unknown path", output)

    def test_unknown_path_fails_open(self):
        values, output = self.scope("scratch/notes.txt")
        self.assertEqual(values["full"], "true")
        self.assertEqual(values["groups"], "all")
        self.assertIn("scratch/notes.txt", output)

    def test_empty_diff_fails_open(self):
        values, _ = self.scope()
        self.assertEqual(values["full"], "true")
        self.assertEqual(values["groups"], "all")

    def test_multiple_groups_are_unioned(self):
        values, _ = self.scope("apps/cards/src/game.ts", "apps/huiguan/server/app.py")
        self.assert_groups(values, "cards", "huiguan")
        self.assertEqual(values["npm_modules"], "cards management softie")
        self.assertEqual(values["build_modules"], "cards slay management softie")
        self.assertEqual(values["regression_groups"], "tools,cards,huiguan")

    def test_markdown_next_to_code_does_not_change_the_selection(self):
        values, _ = self.scope("docs/guide.md", "apps/management/src/app.tsx")
        self.assert_groups(values, "docs", "management")
        # The real save/navigation browser drives Management, Softie and the three
        # expanded modules, so their builds and installs are pulled in too.
        self.assertEqual(values["npm_modules"], "management softie ecology")
        self.assertEqual(values["build_modules"], "management softie ecology aeon world-map")
        self.assertEqual(values["regression_groups"], "tools,management")
        self.assertEqual(values["real_navigation"], "true")

    def test_expanded_module_changes_run_the_save_navigation_but_not_the_mount_harness(self):
        for path, module in (
            ("apps/world-map/src/main.ts", "world-map"),
            ("apps/ecology/src/app.ts", "ecology"),
        ):
            with self.subTest(module=module):
                values, _ = self.scope(path)
                self.assert_groups(values, module)
                builds = values["build_modules"].split()
                self.assertIn(module, builds)
                for dependency in ("management", "softie", "ecology", "aeon", "world-map"):
                    self.assertIn(dependency, builds)
                self.assertEqual(values["real_navigation"], "true")
                self.assertEqual(values["module_lifecycle"], "false")
                self.assertEqual(values["lifecycle_modules"], "")

    def test_activation_core_readme_is_not_treated_as_documentation(self):
        values, _ = self.scope("apps/activation-core/README.md")
        self.assert_groups(values, "activation-core")
        self.assertEqual(values["pnpm"], "true")
        self.assertEqual(values["regression_groups"], "tools,activation-core")
        self.assertEqual(values["full"], "false")

    def test_lab_change_only_wakes_the_lab_job(self):
        values, _ = self.scope("apps/huiguan-lab/client/tests/test_gateway.gd")
        self.assert_groups(values, "lab")
        self.assertEqual(values["lab"], "true")
        self.assertEqual(values["build_modules"], "")
        self.assertEqual(values["build_homepage"], "false")
        self.assertEqual(values["regression_groups"], "tools")


if __name__ == "__main__":
    unittest.main()
