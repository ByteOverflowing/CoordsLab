#!/usr/bin/env python3
"""Registers the app.coordslab:// scheme in the generated Android project so Lichess can return to the app.

usage: python3 tools/android-manifest.py <android-project-dir>
"""
import pathlib
import sys

FILTER = """
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="app.coordslab" android:host="oauth" />
            </intent-filter>
"""

manifest = pathlib.Path(sys.argv[1]) / 'app' / 'src' / 'main' / 'AndroidManifest.xml'
text = manifest.read_text()
if 'app.coordslab' not in text:
    marker = '</activity>'
    if marker not in text:
        sys.exit('AndroidManifest.xml has no <activity>')
    text = text.replace(marker, FILTER + '        ' + marker, 1)
    manifest.write_text(text)
