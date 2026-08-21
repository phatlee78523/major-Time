"""Kiem tra tinh cua frontend.

Mot dau ) thieu trong module ES lam ca trang trang tron, va khong test Python
nao bat duoc. Hai test duoi day chan dung loi do.
"""

import re
import shutil
import subprocess
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parent.parent / "web"
JS_FILES = sorted(WEB.glob("js/**/*.js"))

IMPORT_RE = re.compile(r"""^\s*(?:import|export)\b[^'"]*from\s+['"]([^'"]+)['"]""", re.M)


def test_there_are_modules_to_check():
    assert JS_FILES, "Khong tim thay file JS nao - duong dan web/ co the da doi."


@pytest.mark.skipif(shutil.which("node") is None, reason="Khong co node de kiem cu phap")
@pytest.mark.parametrize("path", JS_FILES, ids=lambda p: str(p.relative_to(WEB)))
def test_module_parses_as_es_module(path, tmp_path):
    # Doi duoi thanh .mjs de node parse theo dung chuan ES module.
    target = tmp_path / f"{path.stem}.mjs"
    target.write_text(path.read_text(encoding="utf-8"), encoding="utf-8")

    result = subprocess.run(
        ["node", "--check", str(target)], capture_output=True, text=True
    )
    assert result.returncode == 0, (
        f"{path.relative_to(WEB)} khong parse duoc:\n{result.stderr}"
    )


@pytest.mark.parametrize("path", JS_FILES, ids=lambda p: str(p.relative_to(WEB)))
def test_relative_imports_point_at_real_files(path):
    """Import go sai ten chi vo ra loi luc chay - bat ngay o day."""
    for spec in IMPORT_RE.findall(path.read_text(encoding="utf-8")):
        if not spec.startswith("."):
            continue  # khong co import tu CDN trong du an nay
        resolved = (path.parent / spec).resolve()
        assert resolved.is_file(), f"{path.relative_to(WEB)} import thieu: {spec}"


def test_index_html_references_files_that_exist():
    html = (WEB / "index.html").read_text(encoding="utf-8")
    refs = re.findall(r'(?:href|src)="(/(?:assets|js)/[^"]+)"', html)
    assert refs, "index.html khong tro toi tai nguyen cuc bo nao."
    for ref in refs:
        assert (WEB / ref.lstrip("/")).is_file(), f"index.html tro toi file khong co: {ref}"
