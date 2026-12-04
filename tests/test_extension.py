"""
Automated Python test suite for DarkModeJutsu Chrome Extension bundle and manifest.
"""
import json
import os
from pathlib import Path
import pytest

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = PROJECT_ROOT / "dist"
MANIFEST_FILE = DIST_DIR / "manifest.json"

def test_manifest_exists_and_is_v3():
    assert MANIFEST_FILE.exists(), "dist/manifest.json must exist"
    with open(MANIFEST_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)
    assert data.get("manifest_version") == 3, "Manifest version must be 3"
    assert data.get("name") == "DarkModeJutsu"
    assert "storage" in data.get("permissions", [])
    assert "alarms" in data.get("permissions", [])
    assert "contextMenus" in data.get("permissions", [])
    assert "scripting" not in data.get("permissions", []), "Unused 'scripting' permission must be omitted for least-privilege"

def test_icons_exist():
    with open(MANIFEST_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)
    icons = data.get("icons", {})
    for size, rel_path in icons.items():
        icon_path = DIST_DIR / rel_path
        assert icon_path.exists(), f"Icon {size}px at {icon_path} must exist"
        assert icon_path.stat().st_size > 0, f"Icon {size}px must not be empty"

def test_popup_and_options_exist():
    popup_html = DIST_DIR / "popup" / "popup.html"
    assert popup_html.exists(), "dist/popup/popup.html must exist"
    
    options_html = DIST_DIR / "options" / "options.html"
    assert options_html.exists(), "dist/options/options.html must exist"

def test_service_worker_entry_exists():
    with open(MANIFEST_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)
    sw_rel = data.get("background", {}).get("service_worker")
    assert sw_rel, "Background service worker must be specified"
    sw_path = DIST_DIR / sw_rel
    assert sw_path.exists(), f"Service worker file {sw_path} must exist"
