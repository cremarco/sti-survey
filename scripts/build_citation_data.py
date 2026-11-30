#!/usr/bin/env python3
"""Compatibility entry point for the shared catalogue citation exporter."""

from pathlib import Path
import subprocess


if __name__ == '__main__':
    script = Path(__file__).with_name('build-citation-data.mjs')
    raise SystemExit(subprocess.call(['node', str(script)]))
