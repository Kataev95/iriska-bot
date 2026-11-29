"""Small architectural guards against recreating the previous monoliths."""
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "miniapp" / "static"


class ArchitectureTests(unittest.TestCase):
    def test_entry_points_stay_composition_roots(self):
        self.assertLessEqual(len((STATIC / "app.js").read_text(encoding="utf-8").splitlines()), 120)
        self.assertLessEqual(len((ROOT / "db.py").read_text(encoding="utf-8").splitlines()), 350)
        for module in (STATIC / "app").rglob("*.mjs"):
            self.assertLessEqual(len(module.read_text(encoding="utf-8").splitlines()), 350, str(module))

    def test_es_modules_import_without_touching_dom_or_starting_timers(self):
        if not shutil.which("node"):
            self.skipTest("Node.js is required for the module contract")
        script = r"""
const {pathToFileURL}=await import('node:url');
const {readdir}=await import('node:fs/promises');
const {join}=await import('node:path');
for(const name of ['document','window','setTimeout','setInterval','fetch']){
  Object.defineProperty(globalThis,name,{configurable:true,get(){throw new Error('Import side effect: '+name);}});
}
async function walk(folder){
  for(const entry of await readdir(folder,{withFileTypes:true})){
    const file=join(folder,entry.name);
    if(entry.isDirectory())await walk(file);
    else if(file.endsWith('.mjs')){
      const exports=await import(pathToFileURL(file).href);
      if(!Object.values(exports).every(value=>typeof value==='function'))throw new Error('Unexpected module export: '+file);
    }
  }
}
await walk(process.argv[1]);
"""
        result = subprocess.run(["node", "--input-type=module", "-e", script, str(STATIC / "app")],
                                capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_current_documentation_local_links_exist(self):
        for name in ["README.md", "MINIAPP_GUIDE.md", "ARCHITECTURE.md", "docs/README.md"]:
            path = ROOT / name
            for target in re.findall(r"(?<!!)\[[^\]]+\]\(([^)]+)\)", path.read_text(encoding="utf-8")):
                if "://" in target or target.startswith("#"):
                    continue
                local = target.split("#", 1)[0]
                self.assertTrue((path.parent / local).exists(), f"{name}: {target}")

    def test_release_notes_are_identified_as_history(self):
        for path in [*ROOT.glob("PETS_WORLD_*.md"), ROOT / "PETS3_RELEASE.md",
                     ROOT / "PETS_HUD_MOBILE.md", *ROOT.glob("RICH_*.md")]:
            self.assertIn("Архив выпуска", path.read_text(encoding="utf-8"), path.name)


if __name__ == "__main__":
    unittest.main()
