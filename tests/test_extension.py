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

def test_privacy_and_license_exist():
    privacy = PROJECT_ROOT / "PRIVACY.md"
    license_file = PROJECT_ROOT / "LICENSE"
    security_file = PROJECT_ROOT / "SECURITY.md"
    notices_file = PROJECT_ROOT / "THIRD_PARTY_NOTICES.md"
    assert privacy.exists() and privacy.stat().st_size > 100, "PRIVACY.md must exist and be populated"
    assert license_file.exists() and "MIT License" in license_file.read_text(encoding="utf-8"), "MIT LICENSE must exist"
    assert security_file.exists() and security_file.stat().st_size > 100, "SECURITY.md must exist"
    assert notices_file.exists() and "Dark Reader" in notices_file.read_text(encoding="utf-8"), "THIRD_PARTY_NOTICES.md must exist"

def test_cws_manifest_compliance():
    with open(MANIFEST_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)
    desc = data.get("description", "")
    assert 0 < len(desc) <= 132, f"Chrome Web Store description must be <= 132 chars (got {len(desc)})"

    allowed_perms = {"storage", "activeTab", "contextMenus", "alarms"}
    perms = set(data.get("permissions", []))
    assert perms.issubset(allowed_perms), f"Unexpected permissions found: {perms - allowed_perms}"
    assert "host_permissions" not in data, "Should not declare unconditional host_permissions"
    assert "https://cdn.jsdelivr.net/*" in data.get("optional_host_permissions", []), "CDN sync must use optional_host_permissions"
    assert "externally_connectable" not in data, "Extension should not expose externally_connectable"

    csp = json.dumps(data.get("content_security_policy", {}))
    assert "unsafe-eval" not in csp and "unsafe-inline" not in csp, "CSP must not allow unsafe-eval or unsafe-inline"

def test_public_readme_has_no_internal_phase_plans():
    readme = (PROJECT_ROOT / "README.md").read_text(encoding="utf-8")
    for marker in ["Phase 1", "Phase 2", "Phase 3", "Phase 4", "Phase 5", "Phase 6", "Phase 7", "Phase 8", "advanced-roadmap"]:
        assert marker not in readme, f"Public README must not contain internal marker: {marker}"
